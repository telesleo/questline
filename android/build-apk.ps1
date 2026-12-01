param(
    [string]$SdkRoot = $env:ANDROID_HOME,
    [string]$JavaHome = $env:JAVA_HOME
)

$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$cache = Join-Path $project '.android-local'
if (!$SdkRoot) { $SdkRoot = $cache }
if (!$JavaHome) { throw 'Set JAVA_HOME to a JDK 17 or newer, or pass -JavaHome.' }

$androidJar = Join-Path $SdkRoot 'platforms/android-35/android.jar'
$tools = Join-Path $SdkRoot 'build-tools/35.0.0'
$javaBin = Join-Path $JavaHome 'bin'
$aapt2 = Join-Path $tools 'aapt2.exe'
$zipalign = Join-Path $tools 'zipalign.exe'
$java = Join-Path $javaBin 'java.exe'
$javac = Join-Path $javaBin 'javac.exe'
$keytool = Join-Path $javaBin 'keytool.exe'
$d8 = Join-Path $tools 'lib/d8.jar'
$signer = Join-Path $tools 'lib/apksigner.jar'
foreach ($required in @($androidJar, $aapt2, $zipalign, $java, $javac, $keytool, $d8, $signer)) {
    if (!(Test-Path -LiteralPath $required -PathType Leaf)) { throw "Missing build tool: $required" }
}

function Invoke-BuildTool([string]$Tool, [string[]]$Arguments) {
    & $Tool @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$(Split-Path -Leaf $Tool) failed with exit code $LASTEXITCODE." }
}

$build = Join-Path $cache ('build-' + [Guid]::NewGuid().ToString('N'))
$classes = Join-Path $build 'classes'
$keystore = Join-Path $cache 'debug.keystore'
$apk = Join-Path $PSScriptRoot 'Questline-debug.apk'
New-Item -ItemType Directory -Force -Path $classes | Out-Null
Push-Location -LiteralPath $project
try {
    Invoke-BuildTool 'npm.cmd' @('run', 'build')

    $resources = Join-Path $build 'resources.zip'
    $unsigned = Join-Path $build 'unsigned.apk'
    $aligned = Join-Path $build 'aligned.apk'
    $signed = Join-Path $build 'signed.apk'
    $bytecode = Join-Path $build 'classes.jar'
    $source = Get-ChildItem -LiteralPath (Join-Path $PSScriptRoot 'src') -Recurse -File -Filter '*.java'

    Invoke-BuildTool $aapt2 @('compile', '--dir', 'android/res', '-o', $resources)
    Invoke-BuildTool $aapt2 @('link', '-I', $androidJar, '--manifest', 'android/AndroidManifest.xml', '-o', $unsigned, $resources)
    Invoke-BuildTool $javac (@('--release', '17', '-encoding', 'UTF-8', '-classpath', $androidJar, '-d', $classes) + $source.FullName)
    [IO.Compression.ZipFile]::CreateFromDirectory($classes, $bytecode)
    Invoke-BuildTool $java @('-cp', $d8, 'com.android.tools.r8.D8', '--min-api', '26', '--lib', $androidJar, '--output', $build, $bytecode)
    $archive = [IO.Compression.ZipFile]::Open($unsigned, 'Update')
    try {
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, (Join-Path $build 'classes.dex'), 'classes.dex') | Out-Null
        $webRoot = Join-Path $project 'dist'
        foreach ($asset in (Get-ChildItem -LiteralPath $webRoot -Recurse -File)) {
            $assetPath = [IO.Path]::GetRelativePath($webRoot, $asset.FullName).Replace('\', '/')
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $asset.FullName, "assets/$assetPath") | Out-Null
        }
    } finally {
        $archive.Dispose()
    }
    Invoke-BuildTool $zipalign @('-f', '4', $unsigned, $aligned)

    if (!(Test-Path -LiteralPath $keystore)) {
        Invoke-BuildTool $keytool @('-genkeypair', '-keystore', $keystore, '-storetype', 'PKCS12', '-storepass', 'android', '-keypass', 'android', '-alias', 'androiddebugkey', '-dname', 'CN=Android Debug,O=Android,C=US', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000')
    }
    Invoke-BuildTool $java @('-jar', $signer, 'sign', '--ks', $keystore, '--ks-pass', 'pass:android', '--out', $signed, $aligned)
    Invoke-BuildTool $java @('-jar', $signer, 'verify', '--verbose', $signed)
    Invoke-BuildTool $zipalign @('-c', '4', $signed)
    Copy-Item -LiteralPath $signed -Destination $apk -Force
    Write-Output $apk
} finally {
    Pop-Location
    $resolvedBuild = (Resolve-Path -LiteralPath $build).ProviderPath
    $resolvedCache = (Resolve-Path -LiteralPath $cache).ProviderPath
    if ((Split-Path -Parent $resolvedBuild) -eq $resolvedCache) {
        Remove-Item -LiteralPath $resolvedBuild -Recurse -Force
    }
}
