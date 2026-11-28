#!/usr/bin/env python3
"""Run locally in a terminal. Never paste your password into chat."""
import getpass, pathlib, subprocess, os, sys
if not sys.stdin.isatty():
    raise SystemExit("Run this script in your own interactive terminal; do not pipe a password.")
root = pathlib.Path(__file__).resolve().parent.parent
first = getpass.getpass('Choose administrator password (12+ characters): ')
second = getpass.getpass('Confirm password: ')
if first != second or len(first) < 12 or len(first.encode()) > 72:
    raise SystemExit('Passwords must match, contain 12+ characters, and be <=72 UTF-8 bytes.')
result = subprocess.run(['node', '--input-type=module', '-e',
    'import {hash} from "bcryptjs"; let p=""; for await(const c of process.stdin)p+=c; process.stdout.write(await hash(p,12));'],
    cwd=root, input=first, text=True, capture_output=True, check=True)
path = root / '.env.owner-hash'
fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
os.fchmod(fd, 0o600)
with os.fdopen(fd, 'w') as output:
    output.write('ADMIN_BOOTSTRAP_EMAIL=adamkassimdusman@gmail.com\nADMIN_BOOTSTRAP_HASH=' + result.stdout.strip() + '\n')
print('Hash saved privately to', path)
print('In Vercel Production, set ADMIN_BOOTSTRAP_EMAIL and paste only the hash value into ADMIN_BOOTSTRAP_HASH. Redeploy.')
print('The plaintext password was not written to disk or printed.')
