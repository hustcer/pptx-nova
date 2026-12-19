#!/usr/bin/env node
import { main } from '../../lib/images/workflow.mjs'
await main('restore', process.argv.slice(2))
