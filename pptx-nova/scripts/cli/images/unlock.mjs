#!/usr/bin/env node
import { main } from '../../lib/images/workflow.mjs'
await main('unlock', process.argv.slice(2))
