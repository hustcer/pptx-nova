#!/usr/bin/env node
import { main } from '../../lib/images/workflow.mjs'
await main('bind', process.argv.slice(2))
