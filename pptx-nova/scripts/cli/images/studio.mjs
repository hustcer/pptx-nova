#!/usr/bin/env node
import { main } from '../../lib/images/workflow.mjs'
await main('studio', process.argv.slice(2))
