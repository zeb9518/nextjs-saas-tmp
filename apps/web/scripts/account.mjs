import { randomBytes, scryptSync } from 'node:crypto'
import { writeFileSync } from 'node:fs'

if(process.argv.includes('--reset')) throw Error('请在个人中心修改密码')
const user = process.argv[2] || 'admin'
if (!/^[a-zA-Z0-9_.-]{1,64}$/.test(user)) throw Error('Invalid username')
const password = process.env.NEW_PASSWORD || randomBytes(15).toString('base64url')
if (password.length > 256 || password.length < 12) throw Error('密码长度应为 12 到 256 个字符')
const salt = randomBytes(16).toString('hex')
const hash = scryptSync(password, salt, 64).toString('hex')
writeFileSync(new URL('../.env.local', import.meta.url),
  `LOGIN_USER=${user}\nLOGIN_SALT=${salt}\nLOGIN_HASH=${hash}\n`,
  { mode: 0o600, flag: 'wx' })
if (!process.env.NEW_PASSWORD) console.log(user, password)
