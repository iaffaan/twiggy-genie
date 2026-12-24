param(
  [ValidateRange(1,65535)][int]$Port=4000,
  [ValidateRange(1,30)][int]$AcceptedSeconds=15,
  [ValidateRange(2,60)][int]$PreparingSeconds=30,
  [ValidateRange(3,90)][int]$OutSeconds=60,
  [ValidateRange(4,120)][int]$DeliveredSeconds=90
)
$ErrorActionPreference='Stop'
$VerbosePreference='SilentlyContinue'
$DebugPreference='SilentlyContinue'
$base="http://127.0.0.1:$Port"

function Assert-Lifecycle($Condition, $Message) {
  if (!$Condition) { throw "Lifecycle check failed: $Message" }
}

function Invoke-Api([string]$Token, [string]$Path, [string]$Method='GET', $Body=$null, [string]$Key=$null, [int]$Expected=200) {
  $headers = @{}
  if ($Token) { $headers.Authorization = "Bearer $Token" }
  if ($Key) { $headers.'Idempotency-Key' = $Key }
  $params = @{
    Uri = "$base/api/$Path"
    Method = $Method
    Headers = $headers
    TimeoutSec = 60
    MaximumRedirection = 0
    UseBasicParsing = $true
  }
  if ($null -ne $Body) {
    $params.ContentType = 'application/json'
    $params.Body = ($Body | ConvertTo-Json -Compress)
  }
  try {
    $res = Invoke-WebRequest @params
    Assert-Lifecycle ($res.StatusCode -eq $Expected) "Expected HTTP $Expected got $($res.StatusCode) on $Method $Path"
    if ($Path.StartsWith('orders')) {
      Assert-Lifecycle ($res.Headers['Cache-Control'] -eq 'no-store') "Missing no-store on $Path"
    }
    if ($res.Content) { return ($res.Content | ConvertFrom-Json) }
    return $null
  } catch {
    if ($_.Exception.Response) {
      $status = [int]$_.Exception.Response.StatusCode
      if ($status -eq $Expected) {
        $raw = $null
        if ($_.ErrorDetails -and $_.ErrorDetails.Message) {
          $raw = $_.ErrorDetails.Message
        } else {
          $stream = $_.Exception.Response.GetResponseStream()
          if ($stream) {
            if ($stream.CanSeek) { $stream.Position = 0 }
            $reader = New-Object System.IO.StreamReader($stream)
            $raw = $reader.ReadToEnd()
            $reader.Close()
          }
        }
        if ($raw) { return ($raw | ConvertFrom-Json) }
        return $null
      }
      throw "Unexpected HTTP $status (expected $Expected) on $Method $Path"
    }
    throw
  }
}

function New-EvalToken {
  $res = Invoke-Api $null 'eval/token' 'POST' @{city='Bengaluru';diet='veg';allergens=@('peanut');budget=500}
  Assert-Lifecycle ($null -ne $res.token) 'token issued'
  return $res.token
}

function Place-Order([string]$Token) {
  Invoke-Api $Token 'cart/items' 'POST' @{dishId='D0618';quantity=1} | Out-Null
  $preview = Invoke-Api $Token 'orders/preview' 'POST' @{}
  Assert-Lifecycle ($null -ne $preview.confirmationId) 'preview confirmation issued'
  $receipt = Invoke-Api $Token 'orders' 'POST' @{confirmationId=$preview.confirmationId}
  Assert-Lifecycle ($receipt.status -eq 'PLACED') 'initial status PLACED'
  return $receipt
}

$tokens = @()
$createdOrders = @()
$stage = 'health'
try {
  foreach ($route in 'health','health/db') {
    Assert-Lifecycle ((Invoke-RestMethod "$base/$route" -TimeoutSec 25).status -eq 'ok') $route
  }

  $stage = '1-5 issue, order and verify PLACED'
  $tA = New-EvalToken
  $tokens += $tA
  $tB = New-EvalToken
  $tokens += $tB
  $order1 = Place-Order $tA
  $createdOrders += $order1.orderId
  $track1 = Invoke-Api $tA "orders/$($order1.orderId)/tracking"
  Assert-Lifecycle ($track1.status -eq 'PLACED' -and $track1.cancellationEligible -and $track1.simulationAccelerated) 'tracking PLACED'
  Assert-Lifecycle ($track1.timeline.Count -eq 1 -and $track1.timeline[0].status -eq 'PLACED') 'initial timeline'
  Write-Output "PASS 1-5: placed order verified in PLACED (eta=$($track1.etaMinutes) min, accelerated=$($track1.simulationAccelerated))"

  $stage = '11-12 cross-user denial'
  $foreignTrack = Invoke-Api $tB "orders/$($order1.orderId)/tracking" 'GET' $null $null 404
  Assert-Lifecycle ($foreignTrack.error.code -eq 'ORDER_NOT_FOUND') 'cross-user tracking denied'
  $foreignCancel = Invoke-Api $tB "orders/$($order1.orderId)/cancel" 'POST' @{} $null 404
  Assert-Lifecycle ($foreignCancel.error.code -eq 'ORDER_NOT_FOUND') 'cross-user cancel denied'
  Write-Output 'PASS 11-12: cross-user tracking and cancellation denied with 404'

  $stage = '9-10,13 place second order and run concurrent cancellation'
  $order2 = Place-Order $tA
  $createdOrders += $order2.orderId
  $raceJobs = 1..2 | ForEach-Object {
    Start-Job -ScriptBlock {
      param($url,$tok,$oid)
      try {
        $r = Invoke-WebRequest -Uri "$url/api/orders/$oid/cancel" -Method POST -Headers @{Authorization="Bearer $tok"} -ContentType 'application/json' -Body '{"reason":"Live cancel test"}' -TimeoutSec 60 -MaximumRedirection 0 -UseBasicParsing
        return [int]$r.StatusCode
      } catch {
        if ($_.Exception.Response) { return [int]$_.Exception.Response.StatusCode }
        return 0
      }
    } -ArgumentList $base,$tA,$order2.orderId
  }
  $raceJobs | Wait-Job | Out-Null
  $raceCodes = @($raceJobs | Receive-Job | Sort-Object)
  $raceJobs | Remove-Job
  Assert-Lifecycle (($raceCodes -join ',') -eq '200,409') "expected concurrent cancel 200,409 got $($raceCodes -join ',')"
  $repeat = Invoke-Api $tA "orders/$($order2.orderId)/cancel" 'POST' @{reason='Repeat'} $null 409
  Assert-Lifecycle ($repeat.error.code -eq 'ORDER_ALREADY_CANCELLED') 'repeat cancel rejected'
  $track2 = Invoke-Api $tA "orders/$($order2.orderId)/tracking"
  Assert-Lifecycle ($track2.status -eq 'CANCELLED' -and !$track2.cancellationEligible -and $track2.timeline.Count -eq 2) 'CANCELLED terminal'
  Write-Output "PASS 9-10,13: concurrent cancel returned $($raceCodes -join ','), CANCELLED terminal (2 events)"

  $stage = '6-8 track automatic lifecycle progression to DELIVERED'
  $seen = New-Object System.Collections.Generic.List[string]
  $deadline = (Get-Date).AddSeconds($DeliveredSeconds + 45)
  while ((Get-Date) -lt $deadline) {
    $t = Invoke-Api $tA "orders/$($order1.orderId)/tracking"
    if (!$seen.Contains($t.status)) {
      $seen.Add($t.status)
      Write-Output "  observed stage: $($t.status) (events=$($t.timeline.Count))"
    }
    if ($t.status -eq 'DELIVERED') { break }
    Start-Sleep -Seconds 2
  }
  $final1 = Invoke-Api $tA "orders/$($order1.orderId)/tracking"
  Assert-Lifecycle ($final1.status -eq 'DELIVERED') "order1 did not reach DELIVERED (stuck at $($final1.status))"
  Assert-Lifecycle (($final1.timeline.status -join ',') -eq 'PLACED,ACCEPTED,PREPARING,OUT_FOR_DELIVERY,DELIVERED') 'complete chronological timeline'
  Assert-Lifecycle (($final1.timeline.sequence -join ',') -eq '1,2,3,4,5') 'strict sequence 1..5'
  $cancelDelivered = Invoke-Api $tA "orders/$($order1.orderId)/cancel" 'POST' @{} $null 409
  Assert-Lifecycle ($cancelDelivered.error.code -eq 'ORDER_ALREADY_DELIVERED') 'delivered cancel denied'
  $receipt1 = Invoke-Api $tA "orders/$($order1.orderId)"
  Assert-Lifecycle ($receipt1.status -eq 'PLACED' -and $receipt1.total -eq $order1.total) 'immutable PLACED receipt preserved'
  Write-Output 'PASS 6-8: full PLACED->ACCEPTED->PREPARING->OUT_FOR_DELIVERY->DELIVERED progression and immutable receipt verified'

  $stage = 'verify cancelled order stayed CANCELLED'
  $recheck2 = Invoke-Api $tA "orders/$($order2.orderId)/tracking"
  Assert-Lifecycle ($recheck2.status -eq 'CANCELLED' -and $recheck2.timeline.Count -eq 2) 'cancelled order untouched by simulator'

  $stage = '14 order history pagination'
  $history1 = Invoke-Api $tA 'orders?page=1&limit=1'
  Assert-Lifecycle ($history1.pagination.total -eq 2 -and $history1.pagination.hasNextPage -and $history1.items.Count -eq 1) 'history page 1'
  $history2 = Invoke-Api $tA 'orders?page=2&limit=1'
  Assert-Lifecycle ($history2.items.Count -eq 1 -and !$history2.pagination.hasNextPage) 'history page 2'
  Write-Output 'PASS 14: order history pagination verified (total=2)'

  Write-Output "ALL LIVE ORDER LIFECYCLE CHECKS PASSED. Persistent synthetic orders created: $($createdOrders.Count)"
} catch {
  throw "Order lifecycle verification failed at $stage."
} finally {
  $failedRevocation = $false
  foreach ($tok in $tokens) {
    try { Invoke-Api $tok 'auth/logout' 'POST' $null $null 204 | Out-Null } catch { $failedRevocation = $true }
  }
  if ($failedRevocation) { throw "Temporary credential revocation failed." }
}
