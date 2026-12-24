param([ValidateRange(1,65535)][int]$Port=4000)
$ErrorActionPreference='Stop'
$health=Invoke-RestMethod "http://127.0.0.1:$Port/health" -TimeoutSec 10 -MaximumRedirection 0
if ($health.service -ne 'twiggy-api') { throw 'Expected a running Twiggy API' }
# Keep all temporary credentials in the Node process, including parallel requests.
node "$PSScriptRoot/verify-checkout.mjs" $Port
if ($LASTEXITCODE -ne 0) { throw 'Checkout verification failed' }
