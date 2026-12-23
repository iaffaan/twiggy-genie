param([ValidateRange(1,65535)][int]$Port=4000)
$ErrorActionPreference='Stop'
$VerbosePreference='SilentlyContinue'
$DebugPreference='SilentlyContinue'
$base="http://localhost:$Port"

function Assert-Cart($Condition,$Check) {
  if(!$Condition){ throw "Mismatch: $Check" }
}

function New-EvalToken($Body) {
  $res = Invoke-RestMethod "$base/api/eval/token" -Method POST -ContentType 'application/json' -Body ($Body | ConvertTo-Json -Compress) -MaximumRedirection 0 -TimeoutSec 60
  Assert-Cart ($null -ne $res.token) 'token issued'
  return $res.token
}

function Revoke-EvalToken([string]$Token) {
  if(!$Token){ return }
  Invoke-WebRequest -Uri "$base/api/auth/logout" -Method POST -Headers @{Authorization="Bearer $Token"} -TimeoutSec 30 -MaximumRedirection 0 -UseBasicParsing | Out-Null
}

function Invoke-Cart([string]$Token,[string]$Route,[string]$Method='GET',$Body=$null,[int]$Expected=200) {
  $headers = @{Authorization="Bearer $Token"}
  $settings = @{Uri="$base/api/$Route";Method=$Method;Headers=$headers;TimeoutSec=60;MaximumRedirection=0;UseBasicParsing=$true}
  if($null -ne $Body){
    $settings.ContentType = 'application/json'
    $settings.Body = ($Body | ConvertTo-Json -Compress)
  }
  try {
    $response = Invoke-WebRequest @settings
    Assert-Cart ($response.StatusCode -eq $Expected) "status $($response.StatusCode) != $Expected on $Method $Route"
    if($response.Content){ return ($response.Content | ConvertFrom-Json) }
    return $null
  } catch {
    if($_.Exception.Response){
      $status = [int]$_.Exception.Response.StatusCode
      if($status -eq $Expected){
        $raw = $null
        if($_.ErrorDetails -and $_.ErrorDetails.Message){
          $raw = $_.ErrorDetails.Message
        } else {
          $stream = $_.Exception.Response.GetResponseStream()
          if($stream){
            if($stream.CanSeek){ $stream.Position = 0 }
            $reader = New-Object System.IO.StreamReader($stream)
            $raw = $reader.ReadToEnd()
            $reader.Close()
          }
        }
        if($raw){ return ($raw | ConvertFrom-Json) }
        return $null
      }
      throw "Unexpected HTTP $status (expected $Expected) on $Method $Route"
    }
    throw
  }
}

$tokens = @()
$stage = 'health'
try {
  foreach($route in 'health','health/db'){
    Assert-Cart ((Invoke-RestMethod "$base/$route" -TimeoutSec 25).status -eq 'ok') $route
  }

  # Scenario A: Bengaluru, veg, peanut allergy, default budget 500 -> D0618 (272) -> set qty 2 -> subtotal 544 + default budget warning
  $stage = 'Scenario A'
  $tA = New-EvalToken @{city='Bengaluru';diet='veg';allergens=@('peanut');budget=500}
  $tokens += $tA
  $emptyA = Invoke-Cart $tA 'cart' 'GET' $null 200
  Assert-Cart ($emptyA.version -eq 0 -and $emptyA.total -eq 0 -and $null -eq $emptyA.etaMinutes) 'empty cart'
  $addA = Invoke-Cart $tA 'cart/items' 'POST' @{dishId='D0618';quantity=1} 200
  Assert-Cart ($addA.items[0].unitPrice -eq 272 -and $addA.subtotal -eq 272 -and $addA.version -eq 1) 'add D0618'
  $setA = Invoke-Cart $tA 'cart/items/D0618' 'PATCH' @{quantity=2} 200
  Assert-Cart ($setA.items[0].quantity -eq 2 -and $setA.subtotal -eq 544 -and $setA.exceedsDefaultBudget -and $setA.version -eq 2) 'set qty 2'
  Write-Output "Scenario A PASS: unit=272 qty=2 subtotal=544 defaultBudgetWarning=true version=$($setA.version)"

  # Scenario B: Add D1815 (R073) while cart holds D0618 (R025) -> 409 CART_RESTAURANT_CONFLICT
  $stage = 'Scenario B'
  $conflict = Invoke-Cart $tA 'cart/items' 'POST' @{dishId='D1815';quantity=1} 409
  Assert-Cart ($conflict.error.code -eq 'CART_RESTAURANT_CONFLICT') 'conflict code'
  $checkB = Invoke-Cart $tA 'cart' 'GET' $null 200
  Assert-Cart ($checkB.version -eq 2 -and $checkB.items.Count -eq 1 -and $checkB.items[0].dishId -eq 'D0618') 'cart preserved'
  Write-Output "Scenario B PASS: CART_RESTAURANT_CONFLICT preserved D0618 v$($checkB.version)"

  # Scenario C: Peanut-allergic user attempts D0010 -> 422 ALLERGEN_CONFLICT
  $stage = 'Scenario C'
  $errC = Invoke-Cart $tA 'cart/items' 'POST' @{dishId='D0010';quantity=1} 422
  Assert-Cart ($errC.error.code -eq 'ALLERGEN_CONFLICT') 'peanut conflict'
  Write-Output "Scenario C PASS: D0010 rejected (ALLERGEN_CONFLICT)"

  # Scenario D: Veg user attempts D0002 -> 422 DIET_RESTRICTED
  $stage = 'Scenario D'
  $errD = Invoke-Cart $tA 'cart/items' 'POST' @{dishId='D0002';quantity=1} 422
  Assert-Cart ($errD.error.code -eq 'DIET_RESTRICTED') 'diet restricted'
  Write-Output "Scenario D PASS: D0002 rejected (DIET_RESTRICTED)"

  # Scenario E: Closed restaurant R013 dish D0305 -> 422 RESTAURANT_CLOSED
  $stage = 'Scenario E'
  $tE = New-EvalToken @{city='Bengaluru';diet='veg';allergens=@('peanut');budget=500}
  $tokens += $tE
  $errE = Invoke-Cart $tE 'cart/items' 'POST' @{dishId='D0305';quantity=1} 422
  Assert-Cart ($errE.error.code -eq 'RESTAURANT_CLOSED') 'closed restaurant'
  Write-Output "Scenario E PASS: R013/D0305 rejected (RESTAURANT_CLOSED)"

  # Scenario F: Two-user cart isolation
  $stage = 'Scenario F'
  $cartE = Invoke-Cart $tE 'cart' 'GET' $null 200
  Assert-Cart ($cartE.items.Count -eq 0 -and $cartE.id -ne $emptyA.id) 'isolated empty cart'
  Invoke-Cart $tE 'cart/items/D0618' 'DELETE' $null 404 | Out-Null
  Write-Output "Scenario F PASS: cross-user isolation verified"

  # Scenario G: Distinct dishes with identical names (D0003 and D0004)
  $stage = 'Scenario G'
  $tG = New-EvalToken @{city='Bengaluru';diet='veg';allergens=@();budget=1500}
  $tokens += $tG
  Invoke-Cart $tG 'cart/items' 'POST' @{dishId='D0003';quantity=1} 200 | Out-Null
  $cartG = Invoke-Cart $tG 'cart/items' 'POST' @{dishId='D0004';quantity=1} 200
  Assert-Cart ($cartG.distinctItemCount -eq 2 -and $cartG.itemCount -eq 2) 'distinct duplicate names'
  Write-Output "Scenario G PASS: D0003 and D0004 distinct (subtotal=$($cartG.subtotal))"

  # Scenario H: Atomic same-restaurant replacement (D0618 -> D0602)
  $stage = 'Scenario H'
  $repH = Invoke-Cart $tA 'cart/items/D0618/replace' 'POST' @{replacementDishId='D0602';quantity=1} 200
  Assert-Cart ($repH.version -eq 3 -and $repH.distinctItemCount -eq 2 -and $repH.subtotal -eq 544) 'atomic replacement'
  Write-Output "Scenario H PASS: partial replacement incremented version once to $($repH.version)"

  # Scenario I: Stale expectedVersion -> 409 CART_VERSION_CONFLICT
  $stage = 'Scenario I'
  $staleI = Invoke-Cart $tA 'cart/items/D0618' 'PATCH' @{quantity=3;expectedVersion=2} 409
  Assert-Cart ($staleI.error.code -eq 'CART_VERSION_CONFLICT') 'stale version'
  $checkI = Invoke-Cart $tA 'cart' 'GET' $null 200
  Assert-Cart ($checkI.version -eq 3) 'version unchanged after stale error'
  Write-Output "Scenario I PASS: stale expectedVersion rejected with 409"

  # Scenario J: Profile change invalidates existing dairy item; removal still works
  $stage = 'Scenario J'
  $tJ = New-EvalToken @{city='Bengaluru';diet='veg';allergens=@();budget=1000}
  $tokens += $tJ
  Invoke-Cart $tJ 'cart/items' 'POST' @{dishId='D0618';quantity=1} 200 | Out-Null
  Invoke-Cart $tJ 'profile' 'PATCH' @{allergens=@('dairy')} 200 | Out-Null
  $staleJ = Invoke-Cart $tJ 'cart' 'GET' $null 200
  Assert-Cart (!$staleJ.items[0].eligible -and !$staleJ.checkoutEligible) 'stale item flagged ineligible'
  Invoke-Cart $tJ 'cart/items/D0618' 'PATCH' @{quantity=2} 422 | Out-Null
  $remJ = Invoke-Cart $tJ 'cart/items/D0618' 'DELETE' $null 200
  Assert-Cart ($remJ.items.Count -eq 0 -and $null -eq $remJ.restaurant) 'ineligible item removed'
  Write-Output "Scenario J PASS: profile change flagged D0618 ineligible, blocked increase, allowed remove"

  # Scenario K: Simultaneous cart mutations (3 adds to same dish + 2 conflicting restaurant adds)
  $stage = 'Scenario K'
  $tK1 = New-EvalToken @{city='Bengaluru';diet='veg';allergens=@();budget=5000}
  $tokens += $tK1
  $jobs = 1..3 | ForEach-Object {
    Start-Job -ScriptBlock {
      param($url,$tok)
      Invoke-RestMethod -Uri "$url/api/cart/items" -Method POST -Headers @{Authorization="Bearer $tok"} -ContentType 'application/json' -Body '{"dishId":"D0618","quantity":1}' -TimeoutSec 60 | Out-Null
      return 200
    } -ArgumentList $base,$tK1
  }
  $jobs | Wait-Job | Out-Null
  $results = $jobs | Receive-Job
  $jobs | Remove-Job
  Assert-Cart (@($results | Where-Object { $_ -eq 200 }).Count -eq 3) 'all 3 concurrent adds succeeded'
  $cartK1 = Invoke-Cart $tK1 'cart' 'GET' $null 200
  Assert-Cart ($cartK1.items[0].quantity -eq 3 -and $cartK1.version -eq 3 -and $cartK1.distinctItemCount -eq 1) 'exact concurrent quantity'

  $tK2 = New-EvalToken @{city='Bengaluru';diet='veg';allergens=@();budget=5000}
  $tokens += $tK2
  $raceJobs = @('D0618','D1815') | ForEach-Object {
    Start-Job -ScriptBlock {
      param($url,$tok,$id)
      try {
        $body = "{`"dishId`":`"$id`",`"quantity`":1}"
        $r = Invoke-WebRequest -Uri "$url/api/cart/items" -Method POST -Headers @{Authorization="Bearer $tok"} -ContentType 'application/json' -Body $body -TimeoutSec 60 -UseBasicParsing
        return [int]$r.StatusCode
      } catch {
        if($_.Exception.Response){ return [int]$_.Exception.Response.StatusCode }
        return 0
      }
    } -ArgumentList $base,$tK2,$_
  }
  $raceJobs | Wait-Job | Out-Null
  $raceCodes = @($raceJobs | Receive-Job | Sort-Object)
  $raceJobs | Remove-Job
  Assert-Cart (($raceCodes -join ',') -eq '200,409') "expected 200,409 got $($raceCodes -join ',')"
  $cartK2 = Invoke-Cart $tK2 'cart' 'GET' $null 200
  Assert-Cart ($cartK2.distinctItemCount -eq 1 -and $cartK2.version -eq 1) 'single winner on restaurant race'
  Write-Output "Scenario K PASS: concurrent adds qty=3 v3; restaurant race=$($raceCodes -join ',')"

  Write-Output "ALL CART SCENARIOS (A-K) PASSED."
} catch {
  throw "Cart verification failed at $stage. $_"
} finally {
  foreach($tok in $tokens){
    try { Revoke-EvalToken $tok } catch {}
  }
}
