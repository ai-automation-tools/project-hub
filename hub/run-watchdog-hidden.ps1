<#
.SYNOPSIS
    What the watchdog's scheduled task runs: Watch-Hubs.ps1 -Restart -Quiet, no window.

.DESCRIPTION
    Point Task Scheduler at conhost.exe, with this script's absolute path:

        conhost.exe --headless pwsh.exe -NoProfile -ExecutionPolicy Bypass -File "<clone>\hub\run-watchdog-hidden.ps1"

    conhost --headless gives pwsh a console that never has a window. pwsh.exe straight from
    the task pops one every 15 minutes, and -WindowStyle Hidden only hides it after it shows.

    The catch is that a headless conhost always exits 0, whatever its child returned, so the
    task's Last Result would read "fine" on every restart. On a failure this ends conhost
    itself, with the watchdog's own exit code.

    Replaces run-watchdog-hidden.vbs, which needs VBScript.
#>
#requires -Version 7
$code = 1    # a watchdog that throws has not checked anything, so that counts as a problem
try {
    & (Join-Path $PSScriptRoot 'Watch-Hubs.ps1') -Restart -Quiet
    $code = $LASTEXITCODE
}
catch { Write-Warning $_ }

# Only ever a conhost that is this process's own headless parent. Run from a terminal, the
# parent is a shell and nothing here touches it.
$parent = (Get-Process -Id $PID).Parent
if ($code -ne 0 -and $parent.ProcessName -eq 'conhost' -and $parent.CommandLine -match '--headless') {
    # Not Stop-Process: that ends it with -1, and the task's result should be the real code.
    $kernel = Add-Type -Namespace ProjectHub -Name Kernel -PassThru -MemberDefinition @'
[DllImport("kernel32.dll")] public static extern bool TerminateProcess(System.IntPtr process, uint exitCode);
'@
    [void] $kernel::TerminateProcess($parent.Handle, [uint32] $code)
}
exit $code
