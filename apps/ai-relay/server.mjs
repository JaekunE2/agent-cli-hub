import {createServer} from 'node:http'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {local} from './config.mjs'
import {controller} from './control.mjs'
import {handler} from './http.mjs'

const root=join(homedir(),'.agent-cli-hub','apps','ai-relay')
const api=await controller(root)
createServer(handler(false,api)).listen(4792,local)
