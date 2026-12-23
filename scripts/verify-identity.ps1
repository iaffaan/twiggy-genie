param([ValidateRange(1,65535)][int]$Port = 4000)
$ErrorActionPreference = 'Stop'
$VerbosePreference = 'SilentlyContinue'
$DebugPreference = 'SilentlyContinue'
$base = "http://localhost:$Port/api"
function Invoke-TwiggyCheck {
    param([string]$Path, [string]$Method, [string]$Credential, [hashtable]$Payload)
    $options = @{ Uri = "$base/$Path"; Method = $Method; TimeoutSec = 60; MaximumRedirection = 0; ErrorAction = 'Stop' }
    if ($Credential) { $options.Headers = @{ Authorization = "Bearer $Credential" } }
    if ($Payload) { $options.ContentType = 'application/json'; $options.Body = ConvertTo-Json $Payload -Compress }
    Invoke-RestMethod @options
}
$stage = 'issue A'
try {
    $inputProfile = @{ diet = 'veg'; city = 'Bengaluru'; allergens = @('peanuts') }
    $first = (Invoke-TwiggyCheck 'eval/token' 'POST' '' $inputProfile).token
    $stage = 'issue B'
    $second = (Invoke-TwiggyCheck 'eval/token' 'POST' '' $inputProfile).token
    if (!$first -or !$second -or $first -ceq $second) { throw 'issue' }
    $stage = 'compare identities'
    $a = Invoke-TwiggyCheck 'profile' 'GET' $first
    $b = Invoke-TwiggyCheck 'profile' 'GET' $second
    if (!$a.id -or !$b.id -or $a.id -eq $b.id -or $a.budget -ne 500 -or $a.allergens[0] -ne 'peanut' -or !$a.address.simulated) { throw 'identity' }
    $stage = 'update A'
    $null = Invoke-TwiggyCheck 'profile' 'PATCH' $first @{ budget = 625; diet = 'jain' }
    $stage = 'confirm persistence and isolation'
    $afterA = Invoke-TwiggyCheck 'profile' 'GET' $first
    $afterB = Invoke-TwiggyCheck 'profile' 'GET' $second
    if ($afterA.id -ne $a.id -or $afterA.budget -ne 625 -or $afterA.diet -ne 'jain' -or (ConvertTo-Json $b -Depth 5) -cne (ConvertTo-Json $afterB -Depth 5)) { throw 'isolation' }
    $stage = 'revoke A'
    $null = Invoke-TwiggyCheck 'auth/logout' 'POST' $first
    $stage = 'reject revoked token'
    try {
        $null = Invoke-TwiggyCheck 'auth/me' 'GET' $first
        throw 'replay'
    } catch {
        if ([int]$_.Exception.Response.StatusCode -ne 401) { throw 'expected 401' }
    }
    $stage = 'verify B remains valid'
    if ((Invoke-TwiggyCheck 'auth/me' 'GET' $second).id -ne $b.id) { throw 'B' }
    $null = Invoke-TwiggyCheck 'auth/logout' 'POST' $second
    Write-Output 'PASS: two fresh identities, persistence, isolation, reuse and revocation.'
} catch {
    throw "Identity check failed during $stage. Sensitive details suppressed."
} finally {
    $first = $null
    $second = $null
}
