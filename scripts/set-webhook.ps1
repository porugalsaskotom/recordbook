$ErrorActionPreference = "Stop"

$webhookUrl = "https://recordbook-bot.porugalsa-s-kotom.workers.dev/webhook"
$tokenSecure = Read-Host "Telegram bot token" -AsSecureString
$secretSecure = Read-Host "TELEGRAM_WEBHOOK_SECRET" -AsSecureString
$tokenPointer = [IntPtr]::Zero
$secretPointer = [IntPtr]::Zero

try {
    $tokenPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($tokenSecure)
    $secretPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secretSecure)
    $token = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($tokenPointer)
    $webhookSecret = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($secretPointer)

    if ([string]::IsNullOrWhiteSpace($token) -or [string]::IsNullOrWhiteSpace($webhookSecret)) {
        throw "Both values are required."
    }

    $body = @{ url = $webhookUrl; secret_token = $webhookSecret; allowed_updates = @("message", "callback_query") } | ConvertTo-Json -Compress
    try {
        $result = Invoke-RestMethod -Method Post -Uri "https://api.telegram.org/bot$token/setWebhook" -ContentType "application/json" -Body $body
    } catch {
        throw "Telegram could not register the webhook. Check the token, secret and Worker URL, then try again."
    }

    if ($result.ok -ne $true) {
        throw "Telegram did not confirm the webhook setup."
    }

    Write-Host "Telegram webhook configured."
} finally {
    if ($tokenPointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($tokenPointer) }
    if ($secretPointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($secretPointer) }
    $token = $null
    $webhookSecret = $null
    $body = $null
    $tokenSecure.Dispose()
    $secretSecure.Dispose()
}
