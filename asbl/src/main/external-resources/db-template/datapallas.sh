#!/bin/sh
# DataPallas command line for Linux and macOS - the twin of datapallas.bat.
# Usage: ./datapallas.sh <command> [arguments]   (or: sh datapallas.sh ...)
# The command's answer and its errors are on the screen, the rest of the run is in logs/datapallas.sh.log

cd "$(dirname "$0")" || exit 1

CLIENT_JVM_OPTS=$(sed -n 's/^CLIENT_JVM_OPTS=//p' config/_internal/documentburster.properties | tr -d '\r')

# lib/burst/* is Java's own classpath wildcard, every jar in that folder; the installation folder has log4j2.xml
exec java $CLIENT_JVM_OPTS -DRUN_LOG=logs/datapallas.sh.log -cp "lib/burst/*:." \
    com.sourcekraft.documentburster.CommandLineRun "$@"
