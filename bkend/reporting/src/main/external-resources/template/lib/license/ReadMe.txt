DataPallas: the licences of the third-party software it ships

  *-LICENSE.txt     the licence texts of the main libraries in lib/burst and lib/perf
  THIRD-PARTY.txt   every jar in lib/burst with its version and licence, written by the package build from each
                    jar's Maven pom (DataPallas's own rb-*.jar are not in it)
  server/           THIRD-PARTY.txt: every jar inside lib/server/rb-server.jar (the web server), written the same way
  frend/            3rdpartylicenses.txt (Server package, Docker image): the JavaScript libraries of the web app
                    (lib/frend) with their licence texts, copied in by the package build from the web app's own build
  agora/            the Agora (_apps/flowkraft/agora): each program in its Docker images with its licence, the npm and
                    Python packages, the GPL-3.0 text for espeak-ng and the credits of the Piper voices

JavaMail is released by Sun with dual license CDDL and GPLv2 with Classpath Exception.

DataPallas chooses to use JavaMail under the GPLv2 license.
For a complete read of JavaMail license please read the mail-LICENSE.txt
