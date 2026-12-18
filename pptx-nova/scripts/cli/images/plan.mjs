#!/usr/bin/env node
import { main } from '../../lib/images/workflow.mjs'
await main('plan', process.argv.slice(2))
