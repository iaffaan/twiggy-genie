param([ValidateRange(1,65535)][int]$Port=4000)
$ErrorActionPreference='Stop'
$VerbosePreference='SilentlyContinue'
$DebugPreference='SilentlyContinue'
$base="http://localhost:$Port"
$restaurants=Get-Content -Raw -Encoding UTF8 (Join-Path $PSScriptRoot '../data/restaurants.json') | ConvertFrom-Json
$dishes=Get-Content -Raw -Encoding UTF8 (Join-Path $PSScriptRoot '../data/dishes.json') | ConvertFrom-Json
$profiles=@(
 @{city='Bengaluru';diet='veg';allergens=@('peanut')},
 @{city='Delhi';diet='jain';allergens=@('gluten')},
 @{city='Mumbai';diet='eggetarian';allergens=@()},
 @{city='Chennai';diet='nonveg';allergens=@('shellfish')},
 @{city='Bengaluru';diet='veg';allergens=@('dairy')},
 @{city='Pune';diet='nonveg';allergens=@()},
 @{city='Hyderabad';diet='nonveg';allergens=@()}
)
function Assert-Commerce($Condition,$Check) {if(!$Condition){throw "Mismatch $Check"}}
function Invoke-Commerce([string]$Route,[string]$Method='GET',[int]$Expected=200){
 $settings=@{Uri="$base/api/$Route";Method=$Method;Headers=@{Authorization="Bearer $token"};TimeoutSec=60;MaximumRedirection=0;UseBasicParsing=$true}
 try {$response=Invoke-WebRequest @settings}
 catch {if($Expected -eq 404 -and [int]$_.Exception.Response.StatusCode -eq 404){return};throw}
 Assert-Commerce ($response.StatusCode -eq $Expected) 'HTTP'
 if($Expected -eq 200){
  Assert-Commerce ($response.Content -notmatch '"description"\s*:') 'projection'
  return ($response.Content|ConvertFrom-Json)
 }
}
$stage='health'
try{
 foreach($route in 'health','health/db'){
  Assert-Commerce ((Invoke-RestMethod "$base/$route" -TimeoutSec 25).status -eq 'ok') $route
 }
 $seen=@()
 foreach($p in $profiles){
  $token=$null
  try{
   $p.budget=1000
   $stage="issue $($p.city) $($p.diet)"
   $token=(Invoke-RestMethod "$base/api/eval/token" -Method POST -ContentType 'application/json' -Body ($p|ConvertTo-Json -Compress) -MaximumRedirection 0 -TimeoutSec 60).token
   Assert-Commerce ($null -ne $token) 'token'
   $stage="oracle $($p.city) $($p.diet)"
   $cityRows=@($restaurants|Where-Object {$_.city -eq $p.city -and $_.is_open})
   $expected=@($dishes|Where-Object {
    $d=$_
    $d.restaurant_id -in $cityRows.id -and $d.price -le $p.budget -and
    ($p.diet -eq 'nonveg' -or ($p.diet -eq 'eggetarian' -and $d.veg_type -ne 'nonveg') -or
    ($d.veg_type -eq 'veg' -and ($p.diet -ne 'jain' -or $d.jain_friendly))) -and
    !($d.allergens|Where-Object {$_ -in $p.allergens})
   }|Sort-Object id)
   $stage="dish list $($p.city) $($p.diet)"
   $page=Invoke-Commerce 'dishes?limit=50'
   Assert-Commerce ($page.pagination.total -eq $expected.Count) 'eligible total'
   Assert-Commerce (($page.items.id -join ',') -eq (($expected|Select-Object -First 50).id -join ',')) 'first page'
   foreach($item in $page.items){
    $src=$dishes|Where-Object {$_.id -eq $item.id}
    Assert-Commerce ($item.orderable -and $item.price -eq $src.price -and $item.estimatedTotal -eq $src.price -and $item.etaMinutes -eq ($src.prep_minutes+$item.travelMinutes)) 'dish fields'
   }
   $stage="restaurants $($p.city)"
   $list=Invoke-Commerce 'restaurants?limit=50'
   $ids=@($expected.restaurant_id|Sort-Object -Unique)
   Assert-Commerce (($list.items.id -join ',') -eq ($ids -join ',')) 'restaurant IDs'
   foreach($row in $list.items){
    $menu=@($expected|Where-Object {$_.restaurant_id -eq $row.id})
    Assert-Commerce ($row.matchingDishes -eq $menu.Count -and $row.cheapestPrice -eq ($menu.price|Measure-Object -Minimum).Minimum) 'summary'
    $seen+=$row.id
   }
   if($p.allergens -contains 'peanut'){
    $stage='Bengaluru direct fixtures'
    Assert-Commerce ((Invoke-Commerce 'auth/me').kind -eq 'evaluation') 'identity'
    Assert-Commerce ((Invoke-Commerce 'restaurants/R001').isOpen) 'R001'
    Assert-Commerce ((Invoke-Commerce 'dishes/D0001').price -eq 343) 'D0001'
    Invoke-Commerce 'dishes/D0002' GET 404
    Invoke-Commerce 'dishes/D0010' GET 404
    Assert-Commerce ((Invoke-Commerce 'dishes/D0013').spiceLevel -eq 0) 'zero'
    $duplicates=Invoke-Commerce 'restaurants/R001/menu?q=rava%20upma'
    Assert-Commerce ('D0003' -in $duplicates.items.id -and 'D0004' -in $duplicates.items.id) 'duplicates'
    $closed=Invoke-Commerce 'restaurants/R013/menu'
    Assert-Commerce (!$closed.restaurant.isOpen -and $closed.items.Count -gt 0 -and !($closed.items|Where-Object {$_.orderable})) 'closed'
    $expectedCuisines=@($cityRows|Where-Object {$_.id -in $ids}|ForEach-Object {$_.cuisine}|Sort-Object -Unique)
    $actual=(Invoke-Commerce 'cuisines?limit=50').items
    Assert-Commerce (!(Compare-Object $expectedCuisines $actual)) 'cuisines'
   }
   Write-Output "$($p.city) $($p.diet) $($p.allergens) verified $($expected.Count) dishes, $($ids.Count) restaurants"
  } finally {
   if($token){
    try {Invoke-Commerce 'auth/logout' POST 204}
    catch {$stage='revocation';throw}
    finally {$token=$null}
   }
  }
 }
 $stage='description isolation'
 foreach($id in 'R001','R007','R023','R041','R058','R077','R096','R111','R118'){Assert-Commerce ($id -in $seen) $id}
 Write-Output 'PASS. Seven temporary tokens revoked. Health, identity, menus, direct records and projections verified.'
} catch {throw "Commerce check failed at $stage. Request details suppressed."}
