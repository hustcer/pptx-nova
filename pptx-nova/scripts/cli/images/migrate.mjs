#!/usr/bin/env node
import { main } from '../../lib/images/workflow.mjs'
await main('migrate', process.argv.slice(2))
