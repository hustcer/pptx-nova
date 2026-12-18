#!/usr/bin/env node
import { main } from '../../lib/images/workflow.mjs'
await main('select', process.argv.slice(2))
