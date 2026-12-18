#!/usr/bin/env node
import { main } from '../../lib/images/workflow.mjs'
await main('doctor', process.argv.slice(2))
