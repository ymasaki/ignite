# macOS のプロセスごとの CPU の仕事量（実行した命令の数）を読む。cpu.mjs が起動し、標準入力の 1 行（PID を空白で区切る）ごとに JSON を 1 行返す。
# 経過時間と違い、同じ端末でほかの作業が動いていても値がほとんど変わらない（権限の要らない proc_pid_rusage を使う）。
import ctypes
import json
import sys

lib = ctypes.CDLL('/usr/lib/libproc.dylib')
buf = (ctypes.c_uint64 * 64)()
# rusage_info_v4 の並び。先頭 16 バイトは UUID
FOOTPRINT, PEAK, INSTRUCTIONS = 9, 30, 31


def read(pid):
    if lib.proc_pid_rusage(int(pid), 4, ctypes.byref(buf)) != 0:
        return None
    return {'instructions': buf[INSTRUCTIONS], 'footprint': buf[FOOTPRINT], 'peak': buf[PEAK]}


for line in sys.stdin:
    print(json.dumps([read(pid) for pid in line.split()]), flush=True)
