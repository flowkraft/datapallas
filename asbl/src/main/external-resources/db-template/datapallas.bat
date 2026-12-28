@echo off
:: DataPallas command line for Windows - the twin of datapallas.sh.
:: Usage: datapallas.bat <command> [arguments]
:: The command's answer and its errors are on the screen, the rest of the run is in logs\datapallas.bat.log
setlocal
cd /d "%~dp0"

for /f "usebackq tokens=1* delims==" %%a in ("config\_internal\documentburster.properties") do if "%%a"=="CLIENT_JVM_OPTS" set "CLIENT_JVM_OPTS=%%b"

:: lib/burst/* is Java's own classpath wildcard, every jar in that folder; the installation folder has log4j2.xml
java %CLIENT_JVM_OPTS% -DRUN_LOG=logs/datapallas.bat.log -cp "lib/burst/*;." com.sourcekraft.documentburster.CommandLineRun %*
exit /b %ERRORLEVEL%
