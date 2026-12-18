#!/usr/bin/env node
import { main } from '../../lib/images/workflow.mjs'
await main('diff', process.argv.slice(2))
