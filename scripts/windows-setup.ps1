param(
  [Parameter(Mandatory)][IO.FileInfo]$Setup,
  [Parameter(Mandatory)][IO.FileInfo]$Newer
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms, System.Drawing

$product = node -e "import('./packages/core/src/index.ts').then((m) => console.log(JSON.stringify(m.product)))" | ConvertFrom-Json
$name = $product.name
$version = [regex]::Match($Setup.Name, '\d+\.\d+\.\d+').Value
$newVersion = [regex]::Match($Newer.Name, '\d+\.\d+\.\d+').Value
$folder = Join-Path $env:LOCALAPPDATA "Programs\$name"
$program = Join-Path $folder "$name.exe"
$settings = Join-Path $env:APPDATA $name
$startMenu = Join-Path ([Environment]::GetFolderPath('Programs')) "$name.lnk"
$desktop = Join-Path ([Environment]::GetFolderPath('Desktop')) "$name.lnk"
$uninstallKey = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\$($product.appId)"
$bookKey = "HKCU:\Software\Classes\$($product.bookExtension)"
$built = (Resolve-Path "dist/$name-win32-x64").Path
$screens = (New-Item -ItemType Directory -Force dist/screens).FullName
$book = Join-Path $env:TEMP "A book & more$($product.bookExtension)"

function Assert([bool]$Condition, [string]$Message) {
  if (-not $Condition) { throw "FAILED: $Message" }
  Write-Host "ok  $Message"
}

function Wait-For([string]$What, [scriptblock]$Probe, [int]$Seconds = 90) {
  $end = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $end) {
    $found = & $Probe
    if ($found) { return $found }
    Start-Sleep -Milliseconds 300
  }
  Save-Screen "timeout"
  throw "FAILED: waited $Seconds seconds for $What"
}

function Save-Screen([string]$Name) {
  try {
    $bounds = [Windows.Forms.SystemInformation]::VirtualScreen
    $picture = [Drawing.Bitmap]::new($bounds.Width, $bounds.Height)
    [Drawing.Graphics]::FromImage($picture).CopyFromScreen($bounds.Location, [Drawing.Point]::Empty, $bounds.Size)
    $picture.Save((Join-Path $screens "$Name.png"))
  } catch {
    Write-Host "No picture of ${Name}: $_"
  }
}

function Get-Window([string]$Title) {
  $all = [Windows.Automation.Condition]::TrueCondition
  [Windows.Automation.AutomationElement]::RootElement.FindAll('Children', $all) |
    Where-Object { $_.Current.Name -like $Title } |
    Select-Object -First 1
}

function Get-Part([string]$Title, [string]$Text) {
  $window = Get-Window $Title
  if (-not $window) { return }
  $window.FindAll('Descendants', [Windows.Automation.Condition]::TrueCondition) |
    Where-Object { $_.Current.Name -like $Text -and $_.Current.AutomationId -ne 'Close' -and $_.Current.IsEnabled -and -not $_.Current.IsOffscreen } |
    Select-Object -First 1
}

function Wait-Part([string]$Title, [string]$Text, [int]$Seconds = 90) {
  Wait-For "'$Text' in '$Title'" { Get-Part $Title $Text } $Seconds
}

function Push-Button([string]$Title, [string]$Text) {
  $button = Wait-Part $Title $Text
  $button.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
}

function Test-Ticked($Box) {
  $Box.GetCurrentPattern([Windows.Automation.TogglePattern]::Pattern).Current.ToggleState -eq 'On'
}

function Test-Chosen($Radio) {
  $Radio.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Current.IsSelected
}

function Invoke-Setup([IO.FileInfo]$File, [string]$Arguments = '/S') {
  (Start-Process $File.FullName $Arguments -Wait -PassThru).ExitCode
}

function Invoke-Uninstall([string]$More = '') {
  $command = [regex]::Match((Get-ItemProperty $uninstallKey).QuietUninstallString, '^"([^"]+)" (.+)$')
  Start-Process $command.Groups[1].Value "$($command.Groups[2].Value) $More" -Wait
  Wait-For 'the uninstall entry to go' { -not (Test-Path $uninstallKey) } | Out-Null
}

function Get-App {
  Get-Process -Name $name -ErrorAction SilentlyContinue
}

function Wait-Window {
  Wait-For 'the app window' { Get-App | Where-Object { $_.MainWindowTitle -eq $name } | Select-Object -First 1 }
}

function Close-App {
  (Wait-Window).CloseMainWindow() | Out-Null
  Wait-For 'the app to close' { -not (Get-App) } | Out-Null
}

function Get-InstalledVersion {
  (Get-ItemProperty $uninstallKey).DisplayVersion
}

function Get-Target([string]$Shortcut) {
  (New-Object -ComObject WScript.Shell).CreateShortcut($Shortcut).TargetPath
}

Assert (-not (Test-Path $uninstallKey)) 'nothing is installed at the start'

$window = "$name Setup*"
Start-Process $Setup.FullName
Wait-Part $window 'Install' | Out-Null
Save-Screen '1-folder'
Assert ($null -ne (Get-Part $window $folder) -or
  ((Get-Window $window).FindAll('Descendants', [Windows.Automation.Condition]::TrueCondition) | Where-Object {
      $pattern = $null
      $_.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern, [ref]$pattern) -and $pattern.Current.Value -eq $folder
    })) "the first screen offers $folder"
Push-Button $window 'Install'
$open = Wait-Part $window 'Open the app' 300
Save-Screen '2-finished'
Assert (Test-Ticked $open) 'Open the app is ticked'
Assert (Test-Ticked (Wait-Part $window 'Add a desktop shortcut')) 'the desktop shortcut is ticked'
Push-Button $window 'Finish'
Wait-Window | Out-Null
Start-Sleep -Seconds 3
Save-Screen '3-app'
Close-App
Assert $true 'the app opens from the last screen and closes'

$expected = Get-ChildItem $built -Recurse -File | Get-FileHash
foreach ($file in $expected) {
  $relative = [IO.Path]::GetRelativePath($built, $file.Path)
  if ((Get-FileHash (Join-Path $folder $relative)).Hash -ne $file.Hash) { throw "FAILED: $relative differs" }
}
$installed = (Get-ChildItem $folder -Recurse -File).Count
Assert ($installed -eq $expected.Count + 1) 'every file is installed, with only the uninstaller added'
Assert ((Get-Target $startMenu) -eq $program) 'the Start menu entry opens the app'
Assert ((Get-Target $desktop) -eq $program) 'the desktop shortcut opens the app'
Assert ((Get-Item $program).VersionInfo.ProductVersion -eq $version) 'the program carries its version'

$entry = Get-ItemProperty $uninstallKey
Assert ($entry.DisplayName -eq $name) 'Windows Settings lists the app'
Assert ($entry.DisplayVersion -eq $version) 'Windows Settings shows the version'
Assert (Test-Path $entry.UninstallString.Trim('"')) 'the uninstaller is there'

$class = "HKCU:\Software\Classes\$((Get-ItemProperty $bookKey).'(default)')"
Assert (Test-Path (Get-ItemProperty "$class\DefaultIcon").'(default)') 'books have their own icon'
Set-Content $book ''
Invoke-Item $book
Wait-Window | Out-Null
$lines = Get-CimInstance Win32_Process -Filter "Name = '$name.exe'" | ForEach-Object CommandLine
Assert ([bool]($lines | Where-Object { $_ -like "*`"$book`"*" })) 'double-clicking a book hands it to the app'
Close-App

$app = Start-Process $program '--remote-debugging-port=9333' -PassThru
$page = Wait-For 'the Home page' {
  try { Invoke-RestMethod http://127.0.0.1:9333/json | Where-Object { $_.title -eq $name } } catch { $null }
}
Assert ($page.url -eq 'app://photobook/index.html') 'the installed app shows Home'
node apps/desktop/tests/try-installed.ts http://127.0.0.1:9333
Assert ($LASTEXITCODE -eq 0) 'the installed app makes a book, adds a HEIC photo and exports it for print'
Wait-Window | Out-Null
Assert ((Invoke-Setup $Newer) -eq 3) 'an upgrade is refused while the app is open'
Assert (-not $app.HasExited) 'the open app is left running'
Assert ((Get-InstalledVersion) -eq $version) 'the installed version is unchanged'
Close-App

Assert (Test-Path $settings) 'the app made its settings folder'
Set-Content (Join-Path $settings 'marker.txt') 'kept'
Remove-Item $desktop
Assert ((Invoke-Setup $Newer) -eq 0) 'a newer setup file upgrades'
Assert ((Get-InstalledVersion) -eq $newVersion) 'Windows Settings shows the new version'
Assert ((Get-Item $program).VersionInfo.ProductVersion -eq $newVersion) 'the program is the new version'
Assert ((Get-ChildItem $folder -Recurse -File).Count -eq $installed) 'no old files are left'
Assert (Test-Path (Join-Path $settings 'marker.txt')) 'settings stay through an upgrade'
Assert (-not (Test-Path $desktop)) 'a removed desktop shortcut does not come back'

Assert ((Invoke-Setup $Setup) -eq 2) 'an older setup file is refused'
Start-Process $Setup.FullName
Wait-Part $window "*$newVersion is already installed*" | Out-Null
Save-Screen '4-older-refused'
Assert $true 'the message names the installed version'
Push-Button $window 'OK'
Assert ((Get-InstalledVersion) -eq $newVersion) 'the newer version is still installed'
Start-Process $program
Wait-Window | Out-Null
Close-App
Assert $true 'the upgraded app opens'

$window = "$name Uninstall*"
Start-Process (Get-ItemProperty $uninstallKey).UninstallString.Trim('"')
$keep = Wait-Part $window 'Keep my settings and backups'
Save-Screen '5-uninstall'
Assert (Test-Chosen $keep) 'keeping settings and backups is the default'
Push-Button $window 'Uninstall'
Push-Button $window 'Close'
Wait-For 'the program folder to go' { -not (Test-Path $folder) } | Out-Null
Assert (-not (Test-Path $uninstallKey)) 'the uninstall entry is gone'
Assert (-not (Test-Path $bookKey)) 'the book file type is gone'
Assert (-not (Test-Path $startMenu)) 'the Start menu entry is gone'
Assert (Test-Path (Join-Path $settings 'marker.txt')) 'settings are kept'

$other = Join-Path $env:TEMP 'My own folder'
New-Item -ItemType Directory -Force $other, (Join-Path $settings 'deep/er') | Out-Null
Set-Content (Join-Path $other 'mine.txt') 'mine'
Copy-Item $book (Join-Path $settings "deep/er/book$($product.bookExtension)")
Set-Content (Join-Path $settings 'deep/er/other.txt') 'other'
Assert ((Invoke-Setup $Setup "/S /D=$other") -eq 0) 'installs into a chosen folder'
Assert (Test-Path $desktop) 'a silent first install adds the desktop shortcut'
Invoke-Uninstall '/REMOVEDATA'
Wait-For 'the program to go' { -not (Test-Path (Join-Path $other "$name.exe")) } | Out-Null
Assert ((@(Get-ChildItem $other -Recurse -File).Name -join ',') -eq 'mine.txt') 'other files in the chosen folder stay'
Wait-For 'the settings to go' { -not (Test-Path (Join-Path $settings 'marker.txt')) } | Out-Null
$left = @(Get-ChildItem $settings -Recurse -File -Force)
Assert ($left.Count -eq 1 -and $left[0].Extension -eq $product.bookExtension) 'settings are removed and books are not'
Assert (-not (Test-Path $desktop)) 'the desktop shortcut is gone'
Assert (Test-Path $book) 'books elsewhere are untouched'
