#!/usr/bin/env node
import { main } from '../../lib/images/workflow.mjs'
await main('repair', process.argv.slice(2))
