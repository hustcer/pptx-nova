#!/usr/bin/env node
import { main } from '../../lib/images/workflow.mjs'
await main('resolve', process.argv.slice(2))
