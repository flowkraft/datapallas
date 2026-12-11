#!/bin/bash
# The machines of a release round, in one settings file: whether the steps start together, how much memory one host
# test server and one Windows VM take, which Windows VMs exist and which lanes each runs for 1 to 4 VMs. The
# orchestrator keeps no machine of its own: it asks this file. asbl/ci/release-layout.example.conf explains every key,
# with the layouts for 1 to 4 VMs; copy what you need from it into the settings file.
#
# SOURCED by asbl/ci/jenkins/release-rehearsal.sh and asbl/ci/jenkins/release-orchestrator.sh (machines_load,
# machines_check, machines_vms_for, machines_lanes_of, machines_schedule, and a round's VMs: machines_vm_memory_set,
# machines_vm_start, machines_vm_shutdown, below); also a command, for a person or an AI agent:
#   bash asbl/ci/release-machines.sh show               the settings as read: the file's values, the defaults for the rest
#   bash asbl/ci/release-machines.sh check <N> <M>      the file's rules for these Advanced values (the steps, the numbers,
#                                                       enough VMs named, the layout's rules): exit 0 with "MACHINES OK
#                                                       ...", or exit 2 with one "REFUSED ..." line per broken rule, with
#                                                       its numbers. Every start of the orchestrator and of a round asks it
#   bash asbl/ci/release-machines.sh check <N> <M> --press   the same, plus what the host must have now for a real round:
#                                                       each added VM's settings file, each VM in libvirt, the memory rule
#                                                       with the host's available memory now (each runner and the host
#                                                       lanes' runner at its real peak, each VM to start at its peak, each
#                                                       VM running at what it can still grow by; a box no round recorded
#                                                       at its default): it only warns, the owner decides; the disk rule: /var
#                                                       keeps MACHINES_MIN_FREE_VAR_GB [50] free after what the runners take
#                                                       there (MACHINES_RUNNER_FIRST_GB [40] for a runner with no image
#                                                       volume yet, MACHINES_RUNNER_ROUND_GB [4] for one whose volume is
#                                                       there) (release-rehearsal.sh start; not a dry round: it starts
#                                                       nothing); each running VM's disk (THE VMS' DISK, below): refused
#                                                       when short, counting what the round frees there as free
#   bash asbl/ci/release-machines.sh vm-disk <name> release|test|press   one VM's disk (machines_vm_disk_ready, THE VMS'
#                                                       DISK below): exit 0 with "VM ... disk: ..." or 2 with "REFUSED ..."
#   bash asbl/ci/release-machines.sh vm-updates <name> hold|let-go   one VM's updates held or let go (machines_vm_updates,
#                                                       THE VMS' UPDATES below), as a round does at its start and its end
#   bash asbl/ci/release-machines.sh schedule <N> <M>   what would run on which machine and when, each part's expected
#                                                       time from the last release runs' marks (asbl/ci/release-estimate.py)
#   bash asbl/ci/release-machines.sh lanes              the time of each lane, and the run it comes from
#   bash asbl/ci/release-machines.sh zram-swap-on | zram-swap-off   what a run does at its start and its end, by hand
#   bash asbl/ci/release-machines.sh vm-memory-setup    the memory settings of every VM named, one VM at a time, the same
#                                                       for each (machines_vms_memory_setup): run it once after changing
#                                                       WIN_VM_MEMORY_GB or WIN_VM_DOCKER_MEMORY_GB, or adding a VM. An
#                                                       off VM is started for it and shut down after; a running VM stays
#                                                       on and takes the settings at its next start
#   N = SPLIT_E2E_FULL_SET_EXECUTION_INTO_N_PARALLEL_JOBS (step 1's full set in N subsets), M =
#   USE_N_NUMBER_OF_WINDOWS_VMS (the Windows lanes over M VMs); 1 to 4 each, 1 = nothing split (the job's defaults).
#   Step 1's full set runs in N runners, each a Docker engine of its own (asbl/ci/e2e-runners.sh): this host's one engine
#   runs one DataPallas e2e set at a time (the shipped compose files fix the container names, the ports and the network).
#   With RELEASE_RUNNERS=no the full set runs whole on this host's engine, so N must be 1.
#
# THE SETTINGS FILE: RELEASE_REHEARSAL_CONF [/root/release-rehearsal.conf], root's, mode 600 or 400, read as shell (the
# file release-rehearsal.sh reads RELEASE_FIXER from). Its keys, each with the default it takes when missing (a key set
# in the caller's environment goes before the file's, for a run from a shell):
#   RELEASE_STEPS [together]    together: after step 0, steps 1, 2 and 3 start at once (the host's parts one after
#                               another, the VM's beside them); in-order: 16.6.2's order (step 1, then steps 2 and 3),
#                               the off switch of every speedup (with N = M = 1 only)
#   RELEASE_SERVER_GB [5]       one host test server's memory (its server, its database containers, the browser); a
#                               runner counts as one until a round recorded a runner's peak (memory.log)
#   RELEASE_RUNNERS [yes]       yes: with the steps together, step 1's full set runs in runners (N of them, 1 the
#                               default), each a Docker engine of its own; no: on this host's engine, as before the
#                               runners (the fallback when a runner fails for its own reason; N must be 1)
#   RELEASE_RUNNER_LIMIT_GB [24]   each runner's memory ceiling: it reserves nothing, a runner takes what it needs
#   RELEASE_WINDOWS_VMS [a]     the Windows VMs that exist, in order: a = win10-dev (win-ci.env); each other VM's
#                               address in WIN_VM_CONF_DIR/win-ci-<name>.env (WIN_HOST only, read after win-ci.env)
#   WIN_VM_MEMORY_GB [24]       one memory for every Windows VM, set on each before a round (virsh --config): a ceiling,
#                               see THE VMS' MEMORY below
#   WIN_VM_DEFAULT_PEAK_GB [12] what the memory rule counts a VM at until a round recorded what a VM really cost this host
#                               (memory.log's pss_kb)
#   WIN_VM_DOCKER_MEMORY_GB [16]   the most Docker takes inside each VM, under WIN_VM_MEMORY_GB (.wslconfig memory=,
#                               written by vm-memory-setup)
#   RELEASE_CI_CONTAINER_LIMIT_GB [12]   the CI's own container dp-ci: see THE MEMORY CEILINGS below
#   RELEASE_MIN_FREE_GB [16]    host memory that should stay free: the form and the press say so, they do not stop a round
#   VM_LANES_<M>_<name>         the lanes VM <name> runs, in order, when the round uses M VMs; missing: the default
#                               layout of that VM's place in RELEASE_WINDOWS_VMS (DEFAULT_LAYOUT_<M>, below)
#   VM_DOMAIN_<name>            the VM's libvirt name [a: win10-dev, any other: win10-dev-<name>]
#   RELEASE_ESTIMATES_FILE      where `release-rehearsal.sh estimate` writes the 16 estimates the job's form reads
#                               [/var/kraft-internalsystems/apps/cvs/custom-jenkins/home/datapallas/release-estimates.json]
# The lanes: pack, docker-proof (step 2's Windows Docker proof), server-light, electron-light, robot.
# The rules of a layout (checked): every lane once; Robot on the pack's VM and last there (it installs the pack's zips,
# and it removes Java); the server light set before the Electron light set when both are on one VM (the Electron
# package empties asbl\dist).
# A ROUND'S VMS (the orchestrator, real runs; virsh on this host): before the round, each VM it uses gets
# WIN_VM_MEMORY_GB as its defined memory when it differs (--config: a running VM takes it at its next start); a VM that
# is off is started, one at a time (machines_vm_start_one_at_a_time: a VM holds all its memory while it boots), and waited
# for until it answers over SSH (dp-ci.sh win ssh ver, VM_SSH_WAIT_SECS [900] at most, every VM_POLL_SECS [15]), else its
# lanes are red; a VM the round started is shut down after its last lane (virsh
# shutdown, then virsh destroy after VM_SHUTDOWN_WAIT_SECS [600]); a VM that was running is left running.
# THE MEMORY CEILINGS sit around the apps, never on them: what the tests start (the Agora, the DB starter packs, third-party
# apps) runs as the e2e proved it, with no limit of its own, inside a box that has one. Each is a ceiling, not a reservation:
# a box takes what it needs up to it and gives it back. A box stays under the box it runs in (machines_check refuses
# otherwise):
#   a runner          RELEASE_RUNNER_LIMIT_GB         docker run --memory (asbl/ci/e2e-runners.sh)
#   a Windows VM      WIN_VM_MEMORY_GB                virsh --config, before a round (below)
#   Docker in a VM    WIN_VM_DOCKER_MEMORY_GB         .wslconfig (vm-memory-setup)
#   the CI container  RELEASE_CI_CONTAINER_LIMIT_GB   docker run --memory (asbl/ci/dp-ci.sh), on this host's engine or in a
#                                                     runner: about twice the biggest seen, 5.9 GiB
# With the runners this host's engine, which its own apps share, holds no app of a round: the auth file and the Linux proof
# run in the host lanes' runner, and only dp-ci stays there, for the build.
# THE VMS' MEMORY, the same for every VM: its size is a ceiling, not a reservation. Windows sees all of it and uses what it
# needs, inside it Docker does the same up to its own ceiling, and the host holds only what Windows really uses. That takes
# KSM on this host (machines_host_memory_sharing_on) and a memory placement rule on the VM (machines_vm_memory_placement_set),
# both set before every round, so a host reboot needs nothing done. A VM gives everything back when it shuts down.
# ZRAM SWAP, for the length of a run: this host's disk swap is small and full of its apps' idle memory, so when RAM runs short
# Linux has nowhere to move idle memory. With USE_UP_TO_N_GB_OF_ZRAM_COMPRESSED_SWAP above 0 (the job's Advanced form: a
# value of the press, not of this file), a run turns on a swap in RAM that keeps what moves
# there compressed (machines_host_zram_swap_on), and turns it off at its end or stop (machines_host_zram_swap_off). Its size
# is a ceiling, not a reservation: it stays empty while RAM is enough. Both do nothing when it already is that way, so any mix
# of starts, stops and failures ends with it off. A run killed outright leaves it on until the next run's end, whatever
# that run's press asked: the mark a run leaves when it turns it on says it is to go, not the press. A reboot removes it,
# nothing of it is kept. The runners and dp-ci may swap (--memory-swap -1): their ceilings are of RAM.
# Other inputs: WIN_CI_CONF [/var/kraft-internalsystems/config/datapallas-ci/win-ci.env] (VM a's, named only),
# WIN_VM_CONF_DIR [/root], RELEASE_MEMINFO [/proc/meminfo], RUN_RECORD_DIR [<LOG_DIR>/runs] (the runs whose marks give
# the times), LOG_DIR [/var/kraft-internalsystems/logs/datapallas-ci].
# Exit codes of the command: 0 ok, 2 refused or a wrong argument.
#
# THE VMS' DISK (machines_vm_disk_ready; owner, 2026-12-10: "can this be automated into the cicd scripts for the windows
# lane?"): on 2026-12-09 VM a's C: had 14.8 GB free, Docker's disk file held 96 GB of unused images and 26 GB of build
# cache, and nothing asked: a full C: shows only as a red lane, hours into a round. Before a VM's first Windows lane, a
# release round deletes Docker's unused images and its build cache there (nothing that ships comes from them, and a release
# builds clean: dp-ci.sh RELEASE_CLEAN_BUILD), then checks; a test run (dp-ci.sh win docker-e2e outside a round) keeps them
# (rebuild only when changed) and deletes them only when the disk is short. Docker's volumes stay. Two rules, each refused
# with its numbers:
#   C: keeps MACHINES_VM_MIN_FREE_C_GB free for what a round writes there beyond what it deletes and writes again in place;
#   Docker has MACHINES_VM_DOCKER_NEED_GB for the images: the free space inside its disk file (docker_data.vhdx, which never
#   gives space back to C:: its size less what `docker system df` counts) plus C:'s free space above its own rule.
# Deleted images leave C: as it was, so when the disk is still short after the deletion, `dp-ci.sh win ready` shrinks Docker's
# disk file and the rules are asked again (owner, 2026-12-11: the repairs at the start of every Windows run, no person
# needed; dp-ci.sh THE VM MADE READY); a release round first has it restart a Docker Desktop that does not answer.
# The press (check --press) asks each running VM the same, counting Docker's reclaimable images and build cache as free
# (the round deletes them), and the empty space of its disk file as C:'s when C: is short (the round shrinks it); a VM it
# cannot ask is a WARN there, and the check before its lanes is the one that refuses.
#
# THE VMS' UPDATES (machines_vm_updates; owner, 2026-12-10: "yes, hold Store updates too"): on 2026-12-09 at 23:48Z Windows
# Update installed WSL 3.0.5 on VM a, its installer stopped WSL, and Docker's engine went down with it; the Store updates
# the WSL app too. The same during a round turns the Windows lanes red. So before a VM's first Windows lane a round waits
# while an update installs there (MACHINES_VM_UPDATES_WAIT_SECS, then refused), pauses Windows Update (the Pause* values of
# HKLM:\SOFTWARE\Microsoft\WindowsUpdate\UX\Settings, as Settings' "Pause updates" writes them) and turns the Store's app
# updates off (the policy AutoDownload=2 of HKLM:\SOFTWARE\Policies\Microsoft\WindowsStore), and writes what it set in
# C:\dp-ci\updates-held-by-a-release-round.txt. Whichever way the round ends (the orchestrator's end, a VM shut down after
# its last part, release-rehearsal.sh stop), it lifts what that file names, and only that: a pause or a policy someone set
# by hand is left as it is, at the start and at the end. The pause also ends by itself after
# MACHINES_VM_UPDATES_HOLD_DAYS, should a round's end not reach the VM (off at the time).
#
# EXAMPLES
#   bash asbl/ci/release-machines.sh check 4 4 --press
#   RELEASE_STEPS=in-order bash asbl/ci/release-machines.sh schedule 1 1
#   RELEASE_REHEARSAL_CONF=asbl/ci/release-layout.example.conf bash asbl/ci/release-machines.sh show   (after chmod 600)

MACHINES_KEYS="RELEASE_STEPS RELEASE_SERVER_GB RELEASE_RUNNERS RELEASE_RUNNER_LIMIT_GB RELEASE_WINDOWS_VMS WIN_VM_MEMORY_GB WIN_VM_DEFAULT_PEAK_GB WIN_VM_DOCKER_MEMORY_GB RELEASE_CI_CONTAINER_LIMIT_GB RELEASE_MIN_FREE_GB RELEASE_ESTIMATES_FILE"
MACHINES_LANES="pack docker-proof server-light electron-light robot"
MACHINES_MIN_FREE_VAR_GB=50   # /var keeps this free at a press: the VMs' overlays and the run's reports grow there
# the zram swap: its one device, zstd because it packs tighter than lz4, used before the disk swap (priority -2)
MACHINES_ZRAM_DEVICE=/dev/zram0
MACHINES_ZRAM_COMPRESSION=zstd
MACHINES_ZRAM_SWAP_PRIORITY=100
MACHINES_ZRAM_RAM_LIMIT_GB=64   # the most of RAM it takes, whatever size the press asks for
MACHINES_ZRAM_OFF_SECS=900   # swapoff reads everything back into RAM: it gives up after this, and the swap stays on
# the /var disk a runner takes in a round (its image store, the volume dp-ci-runner-<n>-docker, and its checkout copy under
# E2E_RUNNERS_HOME, both on /var): a runner with no volume yet copies in this host's images of its list and the CI
# caches (22 GB on 2026-11-05), pulls the rest of what its lane uses, and gets its checkout (9 GB); a runner whose volume
# is there gets each round's new server image (and the CI image when it changed), and keeps the older ones until its
# volume is removed (docker volume rm dp-ci-runner-<n>-docker resets the runner)
MACHINES_RUNNER_FIRST_GB=40
MACHINES_RUNNER_ROUND_GB=4
# what a VM holds of the host when idle (measured 2026-11-06: 5.3 to 6.4 GB). A VM running at a press is already out of
# the available memory by about this much, and can still grow from here to WIN_VM_MEMORY_GB during the round
MACHINES_VM_IDLE_GB=6
# C: on a VM, what a round writes there beyond what it deletes and writes again in place (the pack's asbl\target 6.3 GB
# and asbl\dist 1.7 GB, the npm modules 1.6 GB: measured on VM a, 2026-12-10): the Robot UAT's installs (C:\DataPallas
# and C:\DataPallas-Server, 2.3 GB), the light sets' testground copies of the packages (db-noexe 0.9 GB, db-server 1.0 GB),
# the Windows Docker proof's image file copied over before its docker load (the biggest, the Agora's code-server, 5.9 GB),
# the round's logs and traces in C:\dp-ci and Temp (about 1 GB): 12 GB
MACHINES_VM_MIN_FREE_C_GB=12
# Docker on a VM, the images the Windows lanes hold at once: the server image (1.8 GB) and the Agora's images (10.3 GB for
# 16.7.2: code-server 5.9, letta-code 1.6, voice-worker 1.3, chat2db 0.9, key-proxy 0.3, frend 0.3), twice: a test run
# builds the Agora's there, and its build cache is about the size of the images: 24 GB
MACHINES_VM_DOCKER_NEED_GB=24
MACHINES_VM_UPDATES_WAIT_SECS=1800   # an update installing at a VM's start of a round: waited this long, then refused
MACHINES_VM_UPDATES_HOLD_DAYS=7      # a round's pause ends by itself after this, should the round's end not lift it
# The host lanes' runner: with the runners, step 1's auth file and step 2's Linux proof run in it, one after the other,
# beside the runners of the full set (1 to 4). Its number is fixed, so its images stay in one volume whatever N is
HOST_LANES_RUNNER=5
# The default layouts, by a VM's place in RELEASE_WINDOWS_VMS (plan 16.6.3, "The machines file"): one VM runs every lane in
# 16.6.2's order; with more, the pack and Robot stay together (Robot installs the pack's zips) and the long Windows Docker
# proof gets a VM of its own as soon as there are three
DEFAULT_LAYOUT_1=("pack docker-proof server-light electron-light robot")
DEFAULT_LAYOUT_2=("pack server-light robot" "docker-proof electron-light")
DEFAULT_LAYOUT_3=("pack server-light robot" "docker-proof" "electron-light")
DEFAULT_LAYOUT_4=("pack robot" "server-light" "electron-light" "docker-proof")

# machines_load: the settings file's keys into this shell, each missing one with its default; returns 2 (with a MISSING
# line) when the file exists but others may read or write it
machines_load() {
  local conf="${RELEASE_REHEARSAL_CONF:-/root/release-rehearsal.conf}" key assignments
  if [ -e "$conf" ]; then
    if [ "$(stat -c %u "$conf")" != "$(id -u)" ] || ! case "$(stat -c %a "$conf")" in 600|400) true ;; *) false ;; esac; then
      echo "MISSING a settings file only its owner reads: chown $(id -un) $conf; chmod 600 $conf"
      return 2
    fi
    # the file's values, read in a subshell (it is shell), for the keys of this script only; the caller's environment wins
    assignments=$(
      for key in $MACHINES_KEYS $(compgen -v | grep -E '^(VM_LANES_[1-4]_|VM_DOMAIN_)[a-z0-9]+$'); do unset "$key"; done
      . "$conf" >/dev/null 2>&1
      for key in $MACHINES_KEYS $(compgen -v | grep -E '^(VM_LANES_[1-4]_|VM_DOMAIN_)[a-z0-9]+$'); do
        [ -n "${!key+set}" ] && printf '%s=%q\n' "$key" "${!key}"
      done)
    local assignment name
    while IFS= read -r assignment; do
      [ -n "$assignment" ] || continue
      name="${assignment%%=*}"
      [ -n "${!name+set}" ] || eval "$assignment"   # printf %q's output: one quoted value
    done <<< "$assignments"
  fi
  RELEASE_STEPS="${RELEASE_STEPS:-together}"
  RELEASE_SERVER_GB="${RELEASE_SERVER_GB:-5}"
  RELEASE_RUNNERS="${RELEASE_RUNNERS:-yes}"
  RELEASE_RUNNER_LIMIT_GB="${RELEASE_RUNNER_LIMIT_GB:-24}"
  RELEASE_WINDOWS_VMS="${RELEASE_WINDOWS_VMS:-a}"
  WIN_VM_MEMORY_GB="${WIN_VM_MEMORY_GB:-24}"
  WIN_VM_DEFAULT_PEAK_GB="${WIN_VM_DEFAULT_PEAK_GB:-12}"
  WIN_VM_DOCKER_MEMORY_GB="${WIN_VM_DOCKER_MEMORY_GB:-16}"
  RELEASE_CI_CONTAINER_LIMIT_GB="${RELEASE_CI_CONTAINER_LIMIT_GB:-12}"
  RELEASE_MIN_FREE_GB="${RELEASE_MIN_FREE_GB:-16}"
  USE_UP_TO_N_GB_OF_ZRAM_COMPRESSED_SWAP="${USE_UP_TO_N_GB_OF_ZRAM_COMPRESSED_SWAP:-0}"   # the press's, never a key of the file
  RELEASE_ESTIMATES_FILE="${RELEASE_ESTIMATES_FILE:-/var/kraft-internalsystems/apps/cvs/custom-jenkins/home/datapallas/release-estimates.json}"
  return 0
}

# machines_vms_for <M>: the first M VMs of RELEASE_WINDOWS_VMS
machines_vms_for() { local v n=0; for v in $RELEASE_WINDOWS_VMS; do n=$((n + 1)); [ "$n" -le "$1" ] && printf '%s ' "$v"; done | sed 's/ $//'; }
# machines_lanes_of <M> <name>: the lanes VM <name> runs when the round uses M VMs (its key, else its place's default)
machines_lanes_of() {
  local m="$1" name="$2" key="VM_LANES_$1_$2" place=0 v layout
  if [ -n "${!key+set}" ]; then printf '%s' "${!key}"; return; fi
  for v in $(machines_vms_for "$m"); do
    [ "$v" = "$name" ] && { layout="DEFAULT_LAYOUT_$m[$place]"; printf '%s' "${!layout:-}"; return; }
    place=$((place + 1))
  done
}
# machines_domain_of <name>: the VM's libvirt name
machines_domain_of() {
  local key="VM_DOMAIN_$1"
  if [ -n "${!key:-}" ]; then printf '%s' "${!key}"; elif [ "$1" = a ]; then printf 'win10-dev'; else printf 'win10-dev-%s' "$1"; fi
}
# machines_conf_of <name>: the VM's settings file (VM a: win-ci.env; another: its own, WIN_HOST only)
machines_conf_of() {
  if [ "$1" = a ]; then printf '%s' "${WIN_CI_CONF:-/var/kraft-internalsystems/config/datapallas-ci/win-ci.env}"
  else printf '%s/win-ci-%s.env' "${WIN_VM_CONF_DIR:-/root}" "$1"; fi
}
# machines_vm_state <name>: running, off (defined, not running) or missing (no such VM), from virsh
machines_vm_state() {
  local state
  state=$(virsh domstate "$(machines_domain_of "$1")" 2>/dev/null) || { echo missing; return; }
  case "$state" in running) echo running ;; *) echo off ;; esac
}
# machines_vm_memory_kib <name>: the VM's defined memory and current memory, in KiB ("<memory> <currentMemory>"), from its
# definition (virsh dumpxml --inactive); nothing when virsh cannot read it
machines_vm_memory_kib() {
  local xml
  xml=$(virsh dumpxml --inactive "$(machines_domain_of "$1")" 2>/dev/null) || return 0
  printf '%s %s' "$(grep -oP "<memory unit='KiB'>\K[0-9]+" <<< "$xml" | head -1)" "$(grep -oP "<currentMemory unit='KiB'>\K[0-9]+" <<< "$xml" | head -1)"
}
# machines_vm_memory_set <name> [dry]: WIN_VM_MEMORY_GB as the VM's memory (virsh setmaxmem and setmem, --config) when
# its definition differs; says what it did (dry: what it would do); 1 when it could not
machines_vm_memory_set() {
  local dom want=$((WIN_VM_MEMORY_GB * 1048576)) max cur
  dom=$(machines_domain_of "$1")
  read -r max cur <<< "$(machines_vm_memory_kib "$1")"
  [ -n "${max:-}" ] || { echo "WARN    VM $1 ($dom): its defined memory cannot be read (virsh dumpxml --inactive): left as it is"; return 1; }
  [ "$max" != "$want" ] || [ "${cur:-$max}" != "$want" ] || return 0
  if [ "${2:-}" = dry ]; then
    echo "WOULD   VM $1 ($dom): its memory set to $WIN_VM_MEMORY_GB GB (now $((max / 1048576)) GB; virsh setmaxmem and setmem --config: it takes it at its next start)"
    return 0
  fi
  # lower: the current memory first, then the maximum; higher: the maximum first (current never above maximum)
  if [ "$max" -gt "$want" ]; then
    virsh setmem "$dom" "$want" --config >/dev/null 2>&1 && virsh setmaxmem "$dom" "$want" --config >/dev/null 2>&1
  else
    virsh setmaxmem "$dom" "$want" --config >/dev/null 2>&1 && virsh setmem "$dom" "$want" --config >/dev/null 2>&1
  fi || { echo "WARN    VM $1 ($dom): virsh could not set its memory to $WIN_VM_MEMORY_GB GB: left at $((max / 1048576)) GB"; return 1; }
  echo "VM      $1 ($dom): its memory set to $WIN_VM_MEMORY_GB GB, from $((max / 1048576)) GB (--config: it takes it at its next start)"
}
# machines_host_memory_sharing_on [dry]: KSM on this host, when it is not. Windows writes zeros over all its memory within
# minutes of its start, so without KSM a VM holds its whole size on the host from then on, used or not (measured
# 2026-11-06: 24 GB gone in 2.5 minutes, idle). KSM gives those empty pages back, and a page returns to the VM when Windows
# writes to it. use_zero_pages sends empty pages to the kernel's zero page: without it millions of them chain 256 to a page
# and KSM spends a whole core merging almost nothing. pages_to_scan: the default needs half an hour for one pass over the
# VMs. Windows always sees its full size, so KSM falling behind costs the host memory, never the VM: a failure only warns.
machines_host_memory_sharing_on() {
  local ksm="${RELEASE_KSM_DIR:-/sys/kernel/mm/ksm}"
  [ "$(cat "$ksm/run" 2>/dev/null)" != 1 ] || [ "$(cat "$ksm/use_zero_pages" 2>/dev/null)" != 1 ] ||
    [ "$(cat "$ksm/pages_to_scan" 2>/dev/null)" != 1000 ] || return 0
  if [ "${1:-}" = dry ]; then echo "WOULD   host: KSM on (use_zero_pages, 1000 pages a scan): a VM holds only what Windows uses"; return 0; fi
  if { echo 1000 > "$ksm/pages_to_scan" && echo 1 > "$ksm/use_zero_pages" && echo 1 > "$ksm/run"; } 2>/dev/null; then
    echo "HOST    KSM on (use_zero_pages, 1000 pages a scan): a VM holds only what Windows uses"
  else echo "WARN    host: KSM could not be turned on ($ksm): each VM holds its whole size on the host"; fi
}

# machines_zram_swap_is_on: this host swaps to the zram device now
machines_zram_swap_is_on() {
  awk -v device="$MACHINES_ZRAM_DEVICE" '$1 == device { found = 1 } END { exit !found }' "${RELEASE_SWAPS_FILE:-/proc/swaps}" 2> /dev/null
}
# machines_zram_mark_file: written before a run turns the swap on, gone once it is off. It says the swap is a run's to turn
# off: at the end of any later run, whatever that run's press asked, and at a stop, which knows no press
machines_zram_mark_file() { echo "${LOG_DIR:-/var/kraft-internalsystems/logs/datapallas-ci}/zram-swap-turned-on-by-a-run"; }
# machines_host_zram_swap_on [dry]: the zram swap on, when the press asks for it and it is not. Never in a run's way:
# without it the run has RAM only, as before. The reset clears a device a killed run left half set up
machines_host_zram_swap_on() {
  local sys="${RELEASE_ZRAM_SYS_DIR:-/sys/block/zram0}" what
  [ "${USE_UP_TO_N_GB_OF_ZRAM_COMPRESSED_SWAP:-0}" != 0 ] || return 0
  ! machines_zram_swap_is_on || return 0
  what="zram swap on: up to $USE_UP_TO_N_GB_OF_ZRAM_COMPRESSED_SWAP GB, taking at most $MACHINES_ZRAM_RAM_LIMIT_GB GB of RAM, empty while RAM is enough"
  if [ "${1:-}" = dry ]; then echo "WOULD   host: $what"; return 0; fi
  if { touch "$(machines_zram_mark_file)" && modprobe zram && echo 1 > "$sys/reset" &&
       echo "$MACHINES_ZRAM_COMPRESSION" > "$sys/comp_algorithm" &&
       echo "${USE_UP_TO_N_GB_OF_ZRAM_COMPRESSED_SWAP}G" > "$sys/disksize" && echo "${MACHINES_ZRAM_RAM_LIMIT_GB}G" > "$sys/mem_limit" &&
       mkswap "$MACHINES_ZRAM_DEVICE" && swapon -p "$MACHINES_ZRAM_SWAP_PRIORITY" "$MACHINES_ZRAM_DEVICE"; } > /dev/null 2>&1; then
    echo "HOST    $what"
  else echo "WARN    host: the zram swap could not be turned on ($sys): this run has RAM only"; fi
}
# machines_host_zram_swap_off [dry]: the zram swap off and its device gone, when it is there. Turning it off reads all it holds
# back into RAM, and Linux does not refuse when that does not fit, it kills: with too little available it stays on, said,
# and the next run's end tries again. Only when a run turned it on (machines_zram_mark_file), so a test beside a real run
# cannot reach it. Dry: said when the press asks for it, as that run's start says it
machines_host_zram_swap_off() {
  local sys="${RELEASE_ZRAM_SYS_DIR:-/sys/block/zram0}" mark stored=0 need_gb available_gb
  if [ "${1:-}" = dry ]; then
    [ "${USE_UP_TO_N_GB_OF_ZRAM_COMPRESSED_SWAP:-0}" = 0 ] || echo "WOULD   host: zram swap off"
    return 0
  fi
  mark=$(machines_zram_mark_file)
  [ -e "$mark" ] || return 0
  [ -e "$sys" ] || { rm -f "$mark"; return 0; }   # a reboot took it already
  if machines_zram_swap_is_on; then
    { read -r stored _ < "$sys/mm_stat"; } 2> /dev/null
    need_gb=$(( (${stored:-0} >> 30) + 1 ))
    available_gb=$(machines_available_gb)
    if [ "${available_gb:-0}" -lt "$need_gb" ]; then
      echo "WARN    host: the zram swap stays on: it holds about $need_gb GB, ${available_gb:-0} GB is available (the next run's end tries again)"
      return 0
    fi
    timeout "$MACHINES_ZRAM_OFF_SECS" swapoff "$MACHINES_ZRAM_DEVICE" > /dev/null 2>&1 ||
      { echo "WARN    host: the zram swap stays on: swapoff did not end (the next run's end tries again)"; return 0; }
  fi
  echo 1 > "$sys/reset" 2> /dev/null
  modprobe -r zram 2> /dev/null
  rm -f "$mark"
  echo "HOST    zram swap off"
}
# machines_vm_memory_placement_set <name> [dry]: the VM's memory spread over this host's NUMA nodes by a rule of its own
# (virsh numatune --config), when it has none. NUMA balancing marks idle pages of memory with no rule of its own, and KSM
# cannot see marked pages on this kernel (the fix: Linux d74943a2): it saw 250,000 of a 24 GB VM's 6.2 million pages. The
# rule takes this VM out of the balancing; turning the balancing off would touch every app on the host. 1 when it could not.
machines_vm_memory_placement_set() {
  local dom xml nodes
  dom=$(machines_domain_of "$1")
  xml=$(virsh dumpxml --inactive "$dom" 2>/dev/null) || return 0   # machines_vm_memory_set has said so
  ! grep -q '<numatune>' <<< "$xml" || return 0
  nodes=$(cat "${RELEASE_NUMA_NODES_FILE:-/sys/devices/system/node/online}" 2>/dev/null)
  [ -n "$nodes" ] || { echo "WARN    VM $1 ($dom): this host's NUMA nodes cannot be read: its memory left unplaced, KSM sees little of it"; return 1; }
  if [ "${2:-}" = dry ]; then
    echo "WOULD   VM $1 ($dom): its memory spread over NUMA nodes $nodes (virsh numatune --config: it takes it at its next start)"
    return 0
  fi
  virsh numatune "$dom" --mode interleave --nodeset "$nodes" --config >/dev/null 2>&1 ||
    { echo "WARN    VM $1 ($dom): virsh could not set its memory placement: KSM sees little of its memory"; return 1; }
  echo "VM      $1 ($dom): its memory spread over NUMA nodes $nodes (--config: it takes it at its next start)"
}
# machines_vm_memory_rules <name> [dry]: what every VM gets before a round: its memory and its placement
machines_vm_memory_rules() { machines_vm_memory_set "$@"; machines_vm_memory_placement_set "$@"; }
# machines_vm_docker_memory_script: the PowerShell of machines_vm_docker_memory_set. .wslconfig holds this one setting.
# The logon start: Docker Desktop starts at the VM's logon, so a VM a round starts has Docker for its lanes, with no one at
# it. It takes three settings: Docker's own AutoStart, the Run entry, and no entry of Windows' StartupApproved, which the
# VMs' disk has set to off and which beats the other two (2026-11-06: VM a came up with no Docker).
machines_vm_docker_memory_script() {
  sed "s/@GB@/$WIN_VM_DOCKER_MEMORY_GB/" <<'PS'
$wsl = Join-Path $env:USERPROFILE '.wslconfig'
$want = '[wsl2]' + [char]13 + [char]10 + 'memory=@GB@GB' + [char]13 + [char]10 + 'maxCrashDumpCount=-1' + [char]13 + [char]10
if ((Test-Path $wsl) -and ((Get-Content -Raw $wsl) -ceq $want)) { 'WSLCONFIG same' } else { [IO.File]::WriteAllText($wsl, $want); 'WSLCONFIG written' }
$store = Join-Path $env:APPDATA 'Docker\settings-store.json'
$settings = Get-Content -Raw $store | ConvertFrom-Json
if ($settings.AutoStart -eq $true) { 'AUTOSTART same' } else {
  $settings | Add-Member -Force -NotePropertyName AutoStart -NotePropertyValue $true
  [IO.File]::WriteAllText($store, ($settings | ConvertTo-Json -Depth 20)); 'AUTOSTART on' }
Set-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -Name 'Docker Desktop' -Value 'C:\Program Files\Docker\Docker\Docker Desktop.exe'
$approved = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run'
if ((Get-Item $approved -ErrorAction SilentlyContinue).Property -contains 'Docker Desktop') {
  Remove-ItemProperty $approved -Name 'Docker Desktop'; 'STARTUP allowed' } else { 'STARTUP same' }
PS
}
# machines_vm_docker_memory_set <name>: on the VM, over SSH: Docker's ceiling (.wslconfig: WSL takes it at its next start)
# and Docker Desktop's start at logon; 1 when the VM did not confirm both
machines_vm_docker_memory_set() {
  local dom out said
  dom=$(machines_domain_of "$1")
  out=$(machines_vm_docker_memory_script | WIN_VM="$1" bash asbl/ci/dp-ci.sh win ps 2>&1)
  said=$(tr -d '\r' <<< "$out" | grep -E '^(WSLCONFIG|AUTOSTART|STARTUP) ' | paste -sd',' | sed 's/,/, /g')
  case "$said" in
    WSLCONFIG*AUTOSTART*STARTUP*) echo "VM      $1 ($dom): Docker up to $WIN_VM_DOCKER_MEMORY_GB GB, started at logon ($said): it takes them at WSL's next start" ;;
    *) echo "WARN    VM $1 ($dom): Docker's memory not confirmed: $(tr -d '\r' <<< "$out" | tail -2 | paste -sd' ' | cut -c1-200)"; return 1 ;;
  esac
}
# machines_vms_memory_setup: the same memory settings on every VM named, one VM at a time: each VM started here writes
# zeros over all its memory before KSM gives it back, so two at once could take the host's free memory
machines_vms_memory_setup() {
  local v started rc=0
  machines_host_memory_sharing_on
  for v in $RELEASE_WINDOWS_VMS; do
    machines_vm_memory_rules "$v" || rc=1
    started=no
    if [ "$(machines_vm_state "$v")" = off ]; then machines_vm_start "$v" || { rc=1; continue; }; started=yes; fi
    machines_vm_docker_memory_set "$v" || rc=1
    [ "$started" = no ] || machines_vm_shutdown "$v"
  done
  return "$rc"
}
# machines_vm_disk_script <prune yes|no>: the PowerShell of machines_vm_disk_ready. With yes, first Docker's unused images
# and its build cache deleted (never a volume). Then one line: DISK c_free=<GB> vhdx=<GB> docker_used=<GB>
# reclaimable=<GB> docker=yes|no, in GB of 10^9 bytes as Docker counts them; reclaimable = the images' and the build
# cache's. Docker over SSH uses the CI's own config (dp-ci.sh win_docker_config): the Windows credential helper has no
# logon session there.
machines_vm_disk_script() {
  sed "s/@PRUNE@/$1/" <<'PS'
$env:DOCKER_CONFIG = 'C:\dp-ci\docker-config'
$inv = [Globalization.CultureInfo]::InvariantCulture
function Gb([string]$s) {
  if ($s -match '^([0-9.]+)\s*(B|kB|MB|GB|TB)') {
    $n = [double]::Parse($matches[1], $inv)
    switch ($matches[2]) { 'B' { $n / 1e9 } 'kB' { $n / 1e6 } 'MB' { $n / 1e3 } 'GB' { $n } 'TB' { $n * 1e3 } }
  } else { 0 } }
$i = New-Object Diagnostics.ProcessStartInfo('docker.exe', 'info --format {{.ServerVersion}}')
$i.UseShellExecute = $false; $i.RedirectStandardOutput = $true; $i.RedirectStandardError = $true
$p = [Diagnostics.Process]::Start($i)   # with a time limit: a hung Docker never answers, one asleep took 60 s to wake up
$docker = $p.WaitForExit(180000) -and $p.ExitCode -eq 0; if (-not $p.HasExited) { $p.Kill() }
if ($docker -and '@PRUNE@' -eq 'yes') {
  $i = (& docker image prune -a -f 2>&1 | Select-String 'Total reclaimed space' | Select-Object -Last 1)
  $b = (& docker builder prune -a -f 2>&1 | Select-String 'Total' | Select-Object -Last 1)
  'DISK_FREED images: ' + $i + '; build cache: ' + $b
}
$used = 0.0; $recl = 0.0
if ($docker) {
  foreach ($l in (& docker system df --format '{{.Type}}|{{.Size}}|{{.Reclaimable}}')) {
    $f = $l -split '\|'
    if ($f.Count -lt 3) { continue }
    $used += Gb $f[1]
    if ($f[0] -eq 'Images' -or $f[0] -eq 'Build Cache') { $recl += Gb $f[2] }
  }
}
$vhdx = Join-Path $env:LOCALAPPDATA 'Docker\wsl\disk\docker_data.vhdx'
$v = 0.0; if (Test-Path $vhdx) { $v = (Get-Item $vhdx).Length / 1e9 }
'DISK ' + [string]::Format($inv, 'c_free={0:F1} vhdx={1:F1} docker_used={2:F1} reclaimable={3:F1} docker={4}', (Get-PSDrive C).Free / 1e9, $v, $used, $recl, $(if ($docker) { 'yes' } else { 'no' }))
PS
}
# machines_vm_disk_verdict <mode> <c_free> <vhdx> <docker_used> <reclaimable> <docker yes|no>: the rules on the numbers;
# prints "ok|short <text>" (the press counts the reclaimable as free: the round deletes it)
machines_vm_disk_verdict() {
  awk -v mode="$1" -v c="$2" -v vhdx="$3" -v used="$4" -v recl="$5" -v docker="$6" \
      -v cneed="$MACHINES_VM_MIN_FREE_C_GB" -v dneed="$MACHINES_VM_DOCKER_NEED_GB" 'BEGIN {
    inside = vhdx - used; if (mode == "press") inside += recl; if (inside < 0) inside = 0
    if (mode == "press" && c < cneed && inside >= 5) { c += inside; inside = 0 }   # dp-ci.sh WIN_DOCKER_SHRINK_SHORT_GB
    spare = c - cneed
    room = inside + (spare > 0 ? spare : 0); bad = ""
    if (spare < 0) bad = sprintf("C: has %.1f GB free, under the %d GB a round writes there (MACHINES_VM_MIN_FREE_C_GB)", c, cneed)
    if (docker == "yes" && room < dneed) bad = bad (bad == "" ? "" : "; ") sprintf("Docker has %.1f GB for the images (%.1f GB free inside its disk file%s, %.1f GB of C: above its rule), under the %d GB the Windows lanes hold (MACHINES_VM_DOCKER_NEED_GB)", room, inside, (mode == "press" ? ", the reclaimable counted" : ""), (spare > 0 ? spare : 0), dneed)
    if (bad != "") { print "short " bad; exit }
    printf "ok C: %.1f GB free (rule %d GB); ", c, cneed
    if (docker == "yes") printf "Docker %.1f GB for the images: %.1f GB free inside its disk file (%.1f GB)%s + %.1f GB of C: (rule %d GB)\n", room, inside, vhdx, (mode == "press" ? sprintf(", %.1f GB reclaimable counted", recl) : ""), (spare > 0 ? spare : 0), dneed
    else printf "Docker does not answer: its rule not checked (the Docker lanes say so)\n"
  }'
}
# machines_vm_disk_ready <name> release|test|press [dry]: the VM's disk before its Windows lanes (THE VMS' DISK, above).
# release: Docker's unused images and build cache deleted, then the rules; test: the rules, and the same deletion only when
# short, then the rules again; press: the rules only, the reclaimable counted as free. Exit 0 ("VM ... disk: ..."), 2
# (REFUSED, with the numbers), or 0 with a WARN when the press cannot ask the VM. dry: says what it would do.
machines_vm_disk_ready() {
  local v="$1" mode="$2" dry="${3:-}" dom out line verdict freed rc
  dom=$(machines_domain_of "$v")
  if [ "$dry" = dry ]; then
    echo "WOULD   VM $v ($dom) disk: $([ "$mode" = release ] && echo "delete Docker's unused images and build cache, then ")check C: (${MACHINES_VM_MIN_FREE_C_GB} GB) and Docker's room for the images (${MACHINES_VM_DOCKER_NEED_GB} GB)"
    return 0
  fi
  machines_vm_disk_read() {
    out=$(machines_vm_disk_script "$1" | WIN_VM="$v" bash asbl/ci/dp-ci.sh win ps 2>&1 | tr -d '\r')
    line=$(grep -m1 -E '^DISK c_free=[0-9.]+ vhdx=[0-9.]+ docker_used=[0-9.]+ reclaimable=[0-9.]+ docker=(yes|no)$' <<< "$out")
  }
  machines_vm_ready() { env -u RELEASE_PIN WIN_VM="$v" bash asbl/ci/dp-ci.sh win ready "$@" 2>&1 < /dev/null; }   # the round's own rule, not a lane's
  machines_vm_disk_numbers() { sed -E 's/^DISK c_free=([0-9.]+) vhdx=([0-9.]+) docker_used=([0-9.]+) reclaimable=([0-9.]+) docker=(yes|no)$/\1 \2 \3 \4 \5/' <<< "$line"; }
  [ "$mode" != release ] || machines_vm_ready docker
  machines_vm_disk_read "$([ "$mode" = release ] && echo yes || echo no)"
  if [ -z "$line" ]; then
    [ "$mode" != press ] || { echo "WARN    VM $v ($dom) disk: not asked now ($(tail -1 <<< "$out" | cut -c1-120)): checked before its lanes"; return 0; }
    echo "REFUSED VM $v ($dom) disk: its free space could not be read ($(tail -2 <<< "$out" | paste -sd' ' | cut -c1-160))"; return 2
  fi
  set -- $(machines_vm_disk_numbers)
  verdict=$(machines_vm_disk_verdict "$mode" "$@")
  if [ "$mode" = test ] && [ "${verdict%% *}" = short ] && [ "$5" = yes ]; then
    echo "VM      $v ($dom) disk: short (${verdict#short }): deleting Docker's unused images and build cache"
    machines_vm_disk_read yes
    [ -n "$line" ] || { echo "REFUSED VM $v ($dom) disk: its free space could not be read after the deletion"; return 2; }
    set -- $(machines_vm_disk_numbers)
    verdict=$(machines_vm_disk_verdict "$mode" "$@")
  fi
  freed=$(sed -n 's/^DISK_FREED //p' <<< "$out" | tail -1)
  if [ "$mode" != press ] && [ "${verdict%% *}" = short ]; then
    echo "VM      $v ($dom) disk: still short (${verdict#short }): Docker's disk file shrunk when it has room to give back (dp-ci.sh win ready)"
    machines_vm_ready; rc=$?
    [ "$rc" != 3 ] || { echo "REFUSED VM $v ($dom) disk: an image or a volume of its Docker is gone after the shrink (above)"; return 2; }
    machines_vm_disk_read no
    [ -n "$line" ] || { echo "REFUSED VM $v ($dom) disk: its free space could not be read after the shrink"; return 2; }
    set -- $(machines_vm_disk_numbers)
    verdict=$(machines_vm_disk_verdict "$mode" "$@")
  fi
  case "$verdict" in
    ok*) echo "VM      $v ($dom) disk: ${verdict#ok }${freed:+; freed: $freed}" ;;
    *)   echo "REFUSED VM $v ($dom) disk: ${verdict#short }${freed:+; freed first: $freed}"; return 2 ;;
  esac
}
# machines_vm_updates_script hold|let-go: the PowerShell of machines_vm_updates; its last line is UPDATES_HELD <what>,
# UPDATES_BUSY <why> or UPDATES_LET_GO <what>
machines_vm_updates_script() {
  sed -e "s/@WHAT@/$1/" -e "s/@WAIT@/$MACHINES_VM_UPDATES_WAIT_SECS/" -e "s/@DAYS@/$MACHINES_VM_UPDATES_HOLD_DAYS/" <<'PS'
$k = 'HKLM:\SOFTWARE\Microsoft\WindowsUpdate\UX\Settings'
$sp = 'HKLM:\SOFTWARE\Policies\Microsoft\WindowsStore'
$mark = 'C:\dp-ci\updates-held-by-a-release-round.txt'
$starts = 'PauseUpdatesStartTime', 'PauseFeatureUpdatesStartTime', 'PauseQualityUpdatesStartTime'
$ends = 'PauseUpdatesExpiryTime', 'PauseFeatureUpdatesEndTime', 'PauseQualityUpdatesEndTime'
$inv = [Globalization.CultureInfo]::InvariantCulture
$mine = @(); if (Test-Path $mark) { $mine = @(Get-Content $mark) }
$said = @()
if ('@WHAT@' -eq 'hold') {
  function Busy { try { (New-Object -ComObject Microsoft.Update.Installer).IsBusy } catch { $false } }
  $waited = 0
  while ((Busy) -and $waited -lt @WAIT@) { Start-Sleep 30; $waited += 30 }
  if (Busy) { 'UPDATES_BUSY Windows Update is still installing an update after ' + $waited + ' s'; exit 0 }
  $now = (Get-Date).ToUniversalTime()
  $cur = Get-ItemProperty $k -ErrorAction SilentlyContinue
  $byHand = $false
  if ($cur -and $cur.PauseUpdatesExpiryTime -and -not ($mine -like 'wu *')) {
    try { $byHand = [DateTime]::Parse($cur.PauseUpdatesExpiryTime, $inv, [Globalization.DateTimeStyles]'AdjustToUniversal,AssumeUniversal') -gt $now } catch { $byHand = $true }
  }
  $rec = @()
  if ($byHand) { $said += 'Windows Update paused by hand until ' + $cur.PauseUpdatesExpiryTime + ': left as it is' }
  else {
    if (-not (Test-Path $k)) { New-Item -Path $k -Force | Out-Null }
    $s = $now.ToString('yyyy-MM-ddTHH:mm:ssZ', $inv); $e = $now.AddDays(@DAYS@).ToString('yyyy-MM-ddTHH:mm:ssZ', $inv)
    foreach ($n in $starts) { Set-ItemProperty $k -Name $n -Value $s -Type String }
    foreach ($n in $ends) { Set-ItemProperty $k -Name $n -Value $e -Type String }
    $rec += 'wu ' + $e; $said += 'Windows Update paused until ' + $e
  }
  $p = (Get-ItemProperty $sp -ErrorAction SilentlyContinue).AutoDownload
  if ($p -eq 2 -and -not ($mine -contains 'store')) { $said += "the Store's app updates off by hand (AutoDownload=2): left as they are" }
  else {
    if (-not (Test-Path $sp)) { New-Item -Path $sp -Force | Out-Null }
    Set-ItemProperty $sp -Name AutoDownload -Value 2 -Type DWord
    $rec += 'store'; $said += "the Store's app updates off (policy AutoDownload=2)"
  }
  if ($rec.Count -gt 0) {
    if (-not (Test-Path 'C:\dp-ci')) { New-Item -ItemType Directory -Path 'C:\dp-ci' | Out-Null }
    Set-Content -Path $mark -Value $rec
  } elseif (Test-Path $mark) { Remove-Item $mark }
  'UPDATES_HELD ' + ($said -join '; ')
} else {
  if (-not (Test-Path $mark)) { 'UPDATES_LET_GO nothing: no round holds the updates here'; exit 0 }
  $w = @($mine | Where-Object { $_ -like 'wu *' })
  if ($w.Count -gt 0) {
    $cur = Get-ItemProperty $k -ErrorAction SilentlyContinue
    if ($cur -and $cur.PauseUpdatesExpiryTime -eq $w[0].Substring(3)) {
      foreach ($n in ($starts + $ends)) { Remove-ItemProperty $k -Name $n -ErrorAction SilentlyContinue }
      $said += 'Windows Update resumed'
    } else { $said += 'Windows Update: its pause changed since the round set it (' + $cur.PauseUpdatesExpiryTime + '): left as it is' }
  }
  if ($mine -contains 'store') {
    Remove-ItemProperty $sp -Name AutoDownload -ErrorAction SilentlyContinue
    $said += "the Store's app updates back on"
  }
  Remove-Item $mark
  'UPDATES_LET_GO ' + ($said -join '; ')
}
PS
}
# machines_vm_updates hold|let-go <name> [dry]: THE VMS' UPDATES, on one VM over SSH. hold: exit 0 ("VM ... updates held:
# ...") or 2 (REFUSED: an update still installing, or the VM did not confirm); let-go: exit 0, a WARN when the VM is off or
# did not confirm (the pause then ends by itself)
machines_vm_updates() {
  local what="$1" v="$2" dry="${3:-}" dom out
  dom=$(machines_domain_of "$v")
  if [ "$dry" = dry ]; then
    case "$what" in
      hold) echo "WOULD   VM $v ($dom) updates: wait while one installs, then pause Windows Update and the Store's app updates until the round's end (not a hold set by hand)" ;;
      *)    echo "WOULD   VM $v ($dom) updates: lift what the round held (C:\\dp-ci\\updates-held-by-a-release-round.txt)" ;;
    esac
    return 0
  fi
  if [ "$what" != hold ] && [ "$(machines_vm_state "$v")" = off ]; then
    echo "WARN    VM $v ($dom) updates: the VM is off, so its hold is not lifted now: it ends by itself within $MACHINES_VM_UPDATES_HOLD_DAYS days, or at the next round's end"
    return 0
  fi
  out=$(machines_vm_updates_script "$what" | WIN_VM="$v" bash asbl/ci/dp-ci.sh win ps 2>&1 | tr -d '\r')
  case "$(grep -E '^UPDATES_(HELD|BUSY|LET_GO) ' <<< "$out" | tail -1)" in
    "UPDATES_HELD "*)   echo "VM      $v ($dom) updates held: $(sed -n 's/^UPDATES_HELD //p' <<< "$out" | tail -1)" ;;
    "UPDATES_BUSY "*)   echo "REFUSED VM $v ($dom) updates: $(sed -n 's/^UPDATES_BUSY //p' <<< "$out" | tail -1): its lanes would meet it"; return 2 ;;
    "UPDATES_LET_GO "*) echo "VM      $v ($dom) updates let go: $(sed -n 's/^UPDATES_LET_GO //p' <<< "$out" | tail -1)" ;;
    *) if [ "$what" = hold ]; then
         echo "REFUSED VM $v ($dom) updates: not held, the VM did not confirm ($(tail -2 <<< "$out" | paste -sd' ' | cut -c1-160))"; return 2
       fi
       echo "WARN    VM $v ($dom) updates: not let go, the VM did not confirm ($(tail -2 <<< "$out" | paste -sd' ' | cut -c1-160)): WIN_VM=$v bash asbl/ci/release-machines.sh vm-updates $v let-go" ;;
  esac
}
# machines_duration <seconds>: "15 min", or "40 s" under a minute
machines_duration() { if [ "$1" -ge 60 ]; then echo "$(($1 / 60)) min"; else echo "$1 s"; fi; }
# machines_vm_answers <name>: the VM answers over SSH now (dp-ci.sh win ssh ver)
machines_vm_answers() { WIN_VM="$1" bash asbl/ci/dp-ci.sh win ssh ver >/dev/null 2>&1; }
# machines_vm_start <name>: virsh start, then wait until it answers over SSH (VM_SSH_WAIT_SECS at most); 0 when it does,
# 1 when it did not start or never answered ("VM <name> did not start ...": its lanes are red)
machines_vm_start() {
  local dom waited=0 wait="${VM_SSH_WAIT_SECS:-900}" every="${VM_POLL_SECS:-15}"
  dom=$(machines_domain_of "$1")
  virsh start "$dom" >/dev/null 2>&1 || { echo "VM $1 ($dom) did not start: virsh start failed"; return 1; }
  echo "VM      $1 ($dom): started (virsh start); waiting for its SSH, $(machines_duration "$wait") at most"
  until machines_vm_answers "$1"; do
    [ "$waited" -lt "$wait" ] || { echo "VM $1 ($dom) did not start: no SSH answer within $(machines_duration "$wait") of virsh start"; return 1; }
    sleep "$every"; waited=$((waited + every))
  done
  echo "VM      $1 ($dom): answers over SSH, after about $waited s"
}
# A VM just started holds all its memory: Windows writes zeros over it within 2 min, and KSM folds them back in the minutes
# after (23 GB to 9 GB in 5 min, 2026-11-06). A VM under this is past that.
MACHINES_VM_BOOT_DONE_GB=12
# machines_vm_boot_memory_wait <name>: wait until a VM just started gave the memory of its boot back: first until it is seen
# holding it (VM_BOOT_RISE_SECS [180] at most: it may be past it already), then until it holds under
# MACHINES_VM_BOOT_DONE_GB (VM_BOOT_MEMORY_WAIT_SECS [900] in all). Never red: the VM itself is up.
machines_vm_boot_memory_wait() {
  local dom gb waited=0 wait="${VM_BOOT_MEMORY_WAIT_SECS:-900}" rise="${VM_BOOT_RISE_SECS:-180}" every="${VM_POLL_SECS:-15}" holding=no
  dom=$(machines_domain_of "$1")
  until [ "$waited" -ge "$wait" ]; do
    gb=$(virsh dommemstat "$dom" 2>/dev/null | awk '$1 == "rss" { print int($2 / 1048576) }')
    [ -n "$gb" ] || return 0
    if [ "$gb" -ge "$MACHINES_VM_BOOT_DONE_GB" ]; then holding=yes
    elif [ "$holding" = yes ] || [ "$waited" -ge "$rise" ]; then
      echo "VM      $1 ($dom): gave its boot's memory back (it holds $gb GB), after about $waited s"; return 0
    fi
    sleep "$every"; waited=$((waited + every))
  done
  echo "WARN    VM $1 ($dom): still holds $gb GB $(machines_duration "$wait") after it answered: the next VM starts anyway"
}
# machines_vm_start_one_at_a_time <lock file> <name>: machines_vm_start, the round's other VMs waiting until this one gave
# its boot's memory back: at once they would all hold all of theirs (3 x 24 GB of about 74 GB available), the build running,
# with one KSM thread folding them. Costs no time: a VM's first part waits for the pack, about an hour in. Exit: machines_vm_start's
machines_vm_start_one_at_a_time() {
  local lock rc
  exec {lock}>"$1"
  flock -n "$lock" || { echo "VM      $2: waits its turn, the VMs boot one at a time"; flock "$lock"; }
  machines_vm_start "$2"; rc=$?
  [ "$rc" != 0 ] || machines_vm_boot_memory_wait "$2"
  exec {lock}>&-
  return "$rc"
}
# machines_vm_docker_wait <name>: wait until Docker answers on a VM just started: Docker Desktop comes up after the logon,
# a minute or two after SSH, and a lane asks for it at its very top. Never red by itself: the lane's own check says it.
machines_vm_docker_wait() {
  local dom waited=0 wait="${VM_SSH_WAIT_SECS:-900}" every="${VM_POLL_SECS:-15}"
  dom=$(machines_domain_of "$1")
  until WIN_SSH_SECS=60 WIN_VM="$1" bash asbl/ci/dp-ci.sh win ssh docker info >/dev/null 2>&1; do
    [ "$waited" -lt "$wait" ] || { echo "WARN    VM $1 ($dom): no Docker within $(machines_duration "$wait") of its SSH: its lanes will say so"; return 0; }
    sleep "$every"; waited=$((waited + every))
  done
  echo "VM      $1 ($dom): Docker answers, after about $waited s"
}
# machines_vm_shutdown <name>: virsh shutdown, then virsh destroy when it is still running after VM_SHUTDOWN_WAIT_SECS
machines_vm_shutdown() {
  local dom waited=0 wait="${VM_SHUTDOWN_WAIT_SECS:-600}" every="${VM_POLL_SECS:-15}"
  dom=$(machines_domain_of "$1")
  [ "$(machines_vm_state "$1")" = running ] || { echo "VM      $1 ($dom): off already"; return 0; }
  virsh shutdown "$dom" >/dev/null 2>&1 || echo "WARN    VM $1 ($dom): virsh shutdown failed"
  while [ "$(machines_vm_state "$1")" = running ]; do
    if [ "$waited" -ge "$wait" ]; then
      virsh destroy "$dom" >/dev/null 2>&1
      echo "VM      $1 ($dom): still running $(machines_duration "$wait") after virsh shutdown: virsh destroy"; return 0
    fi
    sleep "$every"; waited=$((waited + every))
  done
  echo "VM      $1 ($dom): shut down (virsh shutdown)"
}
# machines_available_gb: the host's available memory now, in whole GB (GiB, MemAvailable)
machines_available_gb() { awk '/^MemAvailable:/ { printf "%d", $2 / 1048576 }' "${RELEASE_MEMINFO:-/proc/meminfo}"; }
machines_servers_for() { echo $(($1 + 1)); }   # the host test servers of a choice: N subsets + step 2's (the plan's rule)
# machines_runners_used: yes when step 1's full set runs in runners (RELEASE_RUNNERS=yes with the steps together)
machines_runners_used() { [ "$RELEASE_RUNNERS" = yes ] && [ "$RELEASE_STEPS" = together ] && echo yes || echo no; }
# machines_memory_counted: what the memory rule counts: "<runner GB> <host lanes' runner GB> <VM GB>", each kind's real peak
# from the last rounds' memory.log, else its default (asbl/ci/release-estimate.py peaks, the form's calculation too)
machines_memory_counted() {
  python3 -I asbl/ci/release-estimate.py peaks --runs "${RUN_RECORD_DIR:-${LOG_DIR:-/var/kraft-internalsystems/logs/datapallas-ci}/runs}" \
    --server-gb "$RELEASE_SERVER_GB" --vm-gb "$WIN_VM_MEMORY_GB" --vm-default-gb "$WIN_VM_DEFAULT_PEAK_GB" 2>/dev/null ||
    echo "$RELEASE_SERVER_GB $RELEASE_SERVER_GB $WIN_VM_DEFAULT_PEAK_GB"
}
# machines_ceilings_text: a round's memory ceilings, as the job's form says them under its memory line
machines_ceilings_text() {
  echo "ceilings: a runner up to $RELEASE_RUNNER_LIMIT_GB GB, dp-ci in it up to $RELEASE_CI_CONTAINER_LIMIT_GB GB; a VM up to $WIN_VM_MEMORY_GB GB, Docker in it up to $WIN_VM_DOCKER_MEMORY_GB GB"
}
# machines_servers_text <N>: what the memory rule's N + 1 host test servers are, with the runners
machines_servers_text() {
  [ "$(machines_runners_used)" = yes ] || return 0
  case "$1" in
    1) printf '%s' " (runner 1 and the host lanes' runner)" ;;
    2) printf '%s' " (runners 1, 2 and the host lanes' runner)" ;;
    *) printf '%s' " (runners 1 to $1 and the host lanes' runner)" ;;
  esac
}
# machines_runner_disk <N>: "<GB> <what>" the round's runners take on /var: MACHINES_RUNNER_FIRST_GB for each runner with
# no volume yet, MACHINES_RUNNER_ROUND_GB for each whose volume is there (docker volume inspect); "0" without runners
machines_runner_disk() {
  local n k gb=0 new="" kept=""
  n="$1"
  [ "$(machines_runners_used)" = yes ] || { echo 0; return 0; }
  for k in $(seq 1 "$n") "$HOST_LANES_RUNNER"; do
    if docker volume inspect "dp-ci-runner-$k-docker" >/dev/null 2>&1; then kept="$kept $k"; gb=$((gb + MACHINES_RUNNER_ROUND_GB))
    else new="$new $k"; gb=$((gb + MACHINES_RUNNER_FIRST_GB)); fi
  done
  printf '%s ' "$gb"
  [ -z "$new" ] || printf 'runner%s%s with no volume yet x %s GB' "$([ "$(wc -w <<< "$new")" = 1 ] || echo s)" "$new" "$MACHINES_RUNNER_FIRST_GB"
  [ -z "$new" ] || [ -z "$kept" ] || printf ', '
  [ -z "$kept" ] || printf 'runner%s%s with a volume x %s GB' "$([ "$(wc -w <<< "$kept")" = 1 ] || echo s)" "$kept" "$MACHINES_RUNNER_ROUND_GB"
  echo
}

# machines_check <N> <M> [--press]: every rule for these Advanced values; prints one REFUSED line per broken rule (with
# its numbers) and returns 2, or prints MACHINES OK and returns 0
machines_check() {
  local n="$1" m="$2" press="${3:-}" refused=0 vms v lanes lane count place robot_place light_place electron_place
  local key value need available free_var starts="" growing="" servers servers_text runner_gb lanes_gb vm_gb growth disk disk_gb=0 ceilings inner outer
  refuse_rule() { echo "REFUSED $*"; refused=1; }
  case "$n" in 1|2|3|4) ;; *) refuse_rule "SPLIT_E2E_FULL_SET_EXECUTION_INTO_N_PARALLEL_JOBS=$n: it must be 1, 2, 3 or 4" ;; esac
  case "$m" in 1|2|3|4) ;; *) refuse_rule "USE_N_NUMBER_OF_WINDOWS_VMS=$m: it must be 1, 2, 3 or 4" ;; esac
  [ "$refused" = 0 ] || return 2
  case "$RELEASE_STEPS" in
    together) ;;
    in-order) [ "$n" = 1 ] && [ "$m" = 1 ] ||
      refuse_rule "RELEASE_STEPS=in-order runs 16.6.2's order with nothing split: N and M must be 1 (got N=$n, M=$m)" ;;
    *) refuse_rule "RELEASE_STEPS=$RELEASE_STEPS: it must be together or in-order" ;;
  esac
  case "$RELEASE_RUNNERS" in
    yes) ;;
    no) [ "$n" = 1 ] || [ "$RELEASE_STEPS" != together ] ||
          refuse_rule "SPLIT_E2E_FULL_SET_EXECUTION_INTO_N_PARALLEL_JOBS=$n with RELEASE_RUNNERS=no: the full set runs whole on this host's one Docker engine, which runs one DataPallas e2e set at a time (the shipped compose files fix the container names, the ports and the network): N must be 1" ;;
    *) refuse_rule "RELEASE_RUNNERS=$RELEASE_RUNNERS: it must be yes or no" ;;
  esac
  for key in RELEASE_SERVER_GB RELEASE_RUNNER_LIMIT_GB WIN_VM_MEMORY_GB WIN_VM_DEFAULT_PEAK_GB WIN_VM_DOCKER_MEMORY_GB RELEASE_CI_CONTAINER_LIMIT_GB RELEASE_MIN_FREE_GB USE_UP_TO_N_GB_OF_ZRAM_COMPRESSED_SWAP; do
    value="${!key}"; [[ "$value" =~ ^[0-9]+$ ]] || refuse_rule "$key=$value: it must be a whole number of GB"
  done
  # a box stays under the box it runs in: a runaway reaches its own ceiling first and ends there
  for ceilings in "WIN_VM_DOCKER_MEMORY_GB WIN_VM_MEMORY_GB" "RELEASE_CI_CONTAINER_LIMIT_GB RELEASE_RUNNER_LIMIT_GB"; do
    read -r inner outer <<< "$ceilings"
    [[ "${!inner}" =~ ^[0-9]+$ && "${!outer}" =~ ^[0-9]+$ ]] || continue   # not a number: said above
    [ "${!inner}" -lt "${!outer}" ] || refuse_rule "$inner=${!inner}: it runs inside $outer=${!outer}, so it must stay under it"
  done
  for v in $RELEASE_WINDOWS_VMS; do [[ "$v" =~ ^[a-z0-9]+$ ]] || refuse_rule "RELEASE_WINDOWS_VMS names '$v': a VM's name is lowercase letters and digits"; done
  count=$(wc -w <<< "$RELEASE_WINDOWS_VMS")
  if [ "$m" -gt "$count" ]; then
    refuse_rule "USE_N_NUMBER_OF_WINDOWS_VMS=$m, but RELEASE_WINDOWS_VMS has $count VM(s) ($RELEASE_WINDOWS_VMS): the others are not created yet"
    m=$count
  fi
  vms=$(machines_vms_for "$m")
  # the layout for M VMs: every lane once, Robot on the pack's VM and last there, the server light set before Electron
  for lane in $MACHINES_LANES; do
    count=0; for v in $vms; do for value in $(machines_lanes_of "$m" "$v"); do [ "$value" = "$lane" ] && count=$((count + 1)); done; done
    [ "$count" = 1 ] || refuse_rule "the layout for $m VM(s) runs $lane $count times: every lane runs once ($(for v in $vms; do printf 'VM_LANES_%s_%s="%s" ' "$m" "$v" "$(machines_lanes_of "$m" "$v")"; done | sed 's/ $//'))"
  done
  for v in $vms; do
    lanes=$(machines_lanes_of "$m" "$v")
    for lane in $lanes; do case " $MACHINES_LANES " in *" $lane "*) ;; *) refuse_rule "VM_LANES_${m}_$v names '$lane': the lanes are $MACHINES_LANES" ;; esac; done
    place=0; robot_place=""; light_place=""; electron_place=""
    for lane in $lanes; do
      place=$((place + 1))
      case "$lane" in robot) robot_place=$place ;; server-light) light_place=$place ;; electron-light) electron_place=$place ;; esac
    done
    if [ -n "$robot_place" ]; then
      [ "$robot_place" = "$place" ] || refuse_rule "VM_LANES_${m}_$v=\"$lanes\": Robot must be last on its VM (it removes Java)"
      case " $lanes " in *" pack "*) ;; *) refuse_rule "VM_LANES_${m}_$v=\"$lanes\": Robot runs on the pack's VM (it installs the pack's zips)" ;; esac
    fi
    if [ -n "$light_place" ] && [ -n "$electron_place" ] && [ "$electron_place" -lt "$light_place" ]; then
      refuse_rule "VM_LANES_${m}_$v=\"$lanes\": the server light set comes before the Electron light set on one VM (the Electron package empties asbl\\dist)"
    fi
  done
  if [ "$press" = --press ]; then
    # what the host must have now: each added VM's settings file (VM a's win-ci.env is release-publish.sh preflight
    # docker's, at the same start) and each VM in libvirt; the memory rule: each runner and the host lanes' runner, each VM
    # this round would start, and what each VM running now can still grow by, all at real peaks (machines_memory_counted),
    # against what is available now. It only warns: owner, 2026-11-06, the peaks make it worth reading and the choice stays
    # theirs. The disk rule: /var's free disk, less what the runners take there (machines_runner_disk)
    for v in $vms; do
      [ "$v" = a ] || [ -e "$(machines_conf_of "$v")" ] || refuse_rule "VM $v has no settings file $(machines_conf_of "$v")"
      case "$(machines_vm_state "$v")" in
        running) growing="$growing $v" ;;
        off) starts="$starts $v" ;;
        missing) refuse_rule "VM $v (libvirt $(machines_domain_of "$v")) does not exist: not created yet" ;;
      esac
    done
    servers=$(machines_servers_for "$n")
    read -r runner_gb lanes_gb vm_gb <<< "$(machines_memory_counted)"
    growth=$((vm_gb - MACHINES_VM_IDLE_GB)); [ "$growth" -gt 0 ] || growth=0
    if [ "$RELEASE_RUNNERS" = no ] || [ "$RELEASE_STEPS" != together ]; then
      need=$((servers * RELEASE_SERVER_GB)); servers_text="$servers host test servers x $RELEASE_SERVER_GB GB"
    else
      need=$((n * runner_gb + lanes_gb)); servers_text="$n x a runner at $runner_gb GB, the host lanes' runner at $lanes_gb GB"
    fi
    need=$((need + $(wc -w <<< "$growing") * growth + $(wc -w <<< "$starts") * vm_gb))
    available=$(machines_available_gb)
    if [ -z "$available" ]; then refuse_rule "the host's available memory cannot be read (${RELEASE_MEMINFO:-/proc/meminfo})"
    elif [ $((available - need)) -lt "$RELEASE_MIN_FREE_GB" ]; then
      echo "WARN    memory: N=$n M=$m needs $need GB ($servers_text${growing:+, VMs$growing running, each can grow by $growth GB}${starts:+, VMs$starts to start x $vm_gb GB}), $available GB are available now: $((available - need)) GB would stay free, under RELEASE_MIN_FREE_GB=$RELEASE_MIN_FREE_GB; the round starts anyway"
    fi
    free_var=$(df -BG --output=avail /var 2>/dev/null | tail -1 | tr -dc '0-9')
    disk=$(machines_runner_disk "$n"); disk_gb=${disk%% *}
    if [ -z "$free_var" ]; then refuse_rule "disk: /var's free disk cannot be read (df /var)"
    elif [ "$disk_gb" = 0 ] && [ "$free_var" -lt "$MACHINES_MIN_FREE_VAR_GB" ]; then
      refuse_rule "disk: /var has $free_var GB free, under the $MACHINES_MIN_FREE_VAR_GB GB a round keeps free"
    elif [ $((free_var - disk_gb)) -lt "$MACHINES_MIN_FREE_VAR_GB" ]; then
      refuse_rule "disk: N=$n: /var has $free_var GB free, the runners take about $disk_gb GB there (${disk#* }): $((free_var - disk_gb)) GB would stay free, under the $MACHINES_MIN_FREE_VAR_GB GB a round keeps free"
    fi
    # each running VM's disk (THE VMS' DISK): an off one is asked before its lanes, once the round started it
    for v in $growing; do
      disk=$(machines_vm_disk_ready "$v" press); echo "$disk"
      ! grep -q '^REFUSED' <<< "$disk" || refused=1
    done
  fi
  [ "$refused" = 0 ] || return 2
  echo "MACHINES OK steps=$RELEASE_STEPS jobs=$n vms=$m ($vms)$([ "$press" = --press ] && printf ', memory: needs %s GB of %s GB available, %s GB stay free (rule %s); /var %s GB free%s (rule %s)' "$need" "$available" "$((available - need))" "$RELEASE_MIN_FREE_GB" "$free_var" "$([ "$disk_gb" = 0 ] || printf ', the runners take about %s GB, %s GB stay free' "$disk_gb" "$((free_var - disk_gb))")" "$MACHINES_MIN_FREE_VAR_GB")"
}

# machines_full_target: the full set's target of the version to release next (release-state.sh full-lane --choose, dry).
# Before step 0 the checkout still holds the version released last, whose record says where ITS full set ran; when the
# CHANGELOG's first heading names a newer version (the one step 0 sets), that release runs on the other target, as step
# 1's own choice will (release-state.sh: the other side of the newest earlier release's record).
machines_full_target() {
  local commit="${1:-origin/main}" chosen full version next_version
  chosen=$(RELEASE_COMMIT="$commit" DRY_RUN=yes bash asbl/ci/release-state.sh full-lane --choose 2>/dev/null |
    grep -m1 '^FULL_LANE=')
  full=$(printf '%s' "$chosen" | sed -n 's/^FULL_LANE=\([a-z-]*\) .*/\1/p')
  version=$(printf '%s' "$chosen" | sed -n 's/^FULL_LANE=[a-z-]* version=\([0-9][0-9.]*\):.*/\1/p')
  next_version=$(git show "$commit:asbl/src/main/external-resources/db-template/CHANGELOG.md" 2>/dev/null | tr -d '\r' |
    sed -n 's/^## \([0-9][0-9.]*\) - .*/\1/p' | head -1)
  if [ -n "$full" ] && [ -n "$version" ] && [ -n "$next_version" ] && [ "$next_version" != "$version" ]; then
    case "$full" in web) full=docker-server ;; docker-server) full=web ;; esac
  fi
  printf '%s' "${full:-docker-server}"
}
# machines_schedule <N> <M> [<full target>]: the expected schedule (asbl/ci/release-estimate.py schedule)
machines_schedule() {
  local n="$1" m="$2" target="${3:-}" vms v args=() off=""
  vms=$(machines_vms_for "$m")
  for v in $vms; do args+=(--layout "$v=$(machines_lanes_of "$m" "$v")"); done
  for v in $vms; do [ "$v" = a ] || off="$off $v"; done
  [ -n "$target" ] || target=$(machines_full_target)
  python3 -I asbl/ci/release-estimate.py schedule --runs "${RUN_RECORD_DIR:-${LOG_DIR:-/var/kraft-internalsystems/logs/datapallas-ci}/runs}" \
    --target "$target" --jobs "$n" --vms "$vms" "${args[@]}" --steps "$RELEASE_STEPS" --runners "$([ "$RELEASE_RUNNERS" = no ] && echo no || echo yes)" \
    --server-gb "$RELEASE_SERVER_GB" --vm-gb "$WIN_VM_MEMORY_GB" --vm-default-gb "$WIN_VM_DEFAULT_PEAK_GB" \
    --vm-idle-gb "$MACHINES_VM_IDLE_GB" --vms-off "${off# }"
}

# machines_estimates [<full target>]: the 16 Advanced choices, N and M from 1 to 4, as JSON on stdout (asbl/ci/release-
# estimate.py estimates; release-rehearsal.sh estimate writes it where the job's form reads it): the layout of each VM
# count the named VMs allow, and each choice's REFUSED lines of machines_check (its rules, not the host's state now:
# the form reads the memory itself, and the press checks it all again)
machines_estimates() {
  local target="${1:-}" n m v why args=()
  for m in 1 2 3 4; do
    [ "$m" -le "$(wc -w <<< "$RELEASE_WINDOWS_VMS")" ] || continue
    for v in $(machines_vms_for "$m"); do args+=(--layout "$m:$v=$(machines_lanes_of "$m" "$v")"); done
  done
  for n in 1 2 3 4; do
    for m in 1 2 3 4; do
      while IFS= read -r why; do [ -z "$why" ] || args+=(--refused "$n:$m=$why"); done < <(machines_check "$n" "$m" | sed -n 's/^REFUSED //p')
    done
  done
  [ -n "$target" ] || target=$(machines_full_target)
  python3 -I asbl/ci/release-estimate.py estimates --runs "${RUN_RECORD_DIR:-${LOG_DIR:-/var/kraft-internalsystems/logs/datapallas-ci}/runs}" \
    --target "$target" --vms-named "$RELEASE_WINDOWS_VMS" "${args[@]}" --steps "$RELEASE_STEPS" --runners "$([ "$RELEASE_RUNNERS" = no ] && echo no || echo yes)" \
    --server-gb "$RELEASE_SERVER_GB" \
    --vm-gb "$WIN_VM_MEMORY_GB" --vm-default-gb "$WIN_VM_DEFAULT_PEAK_GB" --vm-idle-gb "$MACHINES_VM_IDLE_GB" \
    --min-free-gb "$RELEASE_MIN_FREE_GB" \
    --ceilings "$(machines_ceilings_text)"
}

machines_show() {
  local m v key
  for key in $MACHINES_KEYS; do printf '%s=%s\n' "$key" "${!key}"; done
  for m in $(seq 1 "$(wc -w <<< "$RELEASE_WINDOWS_VMS")" | head -4); do   # the layouts the named VMs can use
    for v in $(machines_vms_for "$m"); do printf 'VM_LANES_%s_%s="%s"\n' "$m" "$v" "$(machines_lanes_of "$m" "$v")"; done
  done
  for v in $RELEASE_WINDOWS_VMS; do printf 'VM %s: libvirt %s, settings %s\n' "$v" "$(machines_domain_of "$v")" "$(machines_conf_of "$v")"; done
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  set -uo pipefail
  cd "$(dirname "$0")/../.." || exit 2
  machines_load || exit 2
  case "${1:-help}" in
    show)     machines_show ;;
    check)    [ "$#" -ge 3 ] || { echo "usage: $0 check <N> <M> [--press]"; exit 2; }; machines_check "$2" "$3" "${4:-}"; exit $? ;;
    schedule) [ "$#" -ge 3 ] || { echo "usage: $0 schedule <N> <M>"; exit 2; }
              machines_check "$2" "$3" >/dev/null || { machines_check "$2" "$3"; exit 2; }; machines_schedule "$2" "$3" ;;
    vm-memory-setup) machines_vms_memory_setup; exit $? ;;
    vm-disk)  [ "$#" -ge 3 ] || { echo "usage: $0 vm-disk <name> release|test|press"; exit 2; }
              case "$3" in release|test|press) ;; *) echo "usage: $0 vm-disk <name> release|test|press"; exit 2 ;; esac
              machines_vm_disk_ready "$2" "$3"; exit $? ;;
    vm-updates) [ "$#" -ge 3 ] && { [ "$3" = hold ] || [ "$3" = let-go ]; } || { echo "usage: $0 vm-updates <name> hold|let-go"; exit 2; }
              machines_vm_updates "$3" "$2"; exit $? ;;
    zram-swap-on)  machines_host_zram_swap_on; exit 0 ;;
    zram-swap-off) machines_host_zram_swap_off; exit 0 ;;
    lanes)    python3 -I asbl/ci/release-estimate.py lanes --runs "${RUN_RECORD_DIR:-${LOG_DIR:-/var/kraft-internalsystems/logs/datapallas-ci}/runs}" ;;
    help|-h|--help) sed -n '2,/^MACHINES_KEYS=/p' "$0" | sed '$d' | sed 's/^# \{0,1\}//' ;;
    *) echo "usage: $0 show|check <N> <M> [--press]|schedule <N> <M>|lanes|vm-memory-setup|vm-disk <name> release|test|press|vm-updates <name> hold|let-go|zram-swap-on|zram-swap-off|help"; exit 2 ;;
  esac
fi
