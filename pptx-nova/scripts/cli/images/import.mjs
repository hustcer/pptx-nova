#!/usr/bin/env node
import { main } from '../../lib/images/workflow.mjs'
await main('import', process.argv.slice(2))
