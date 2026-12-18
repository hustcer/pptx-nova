#!/usr/bin/env node
import { main } from '../../lib/images/workflow.mjs'
await main('status', process.argv.slice(2))
