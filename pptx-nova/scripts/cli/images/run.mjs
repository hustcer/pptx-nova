#!/usr/bin/env node
import { main } from '../../lib/images/workflow.mjs'
await main('run', process.argv.slice(2))
