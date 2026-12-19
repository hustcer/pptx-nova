#!/usr/bin/env node
import { main } from '../../lib/images/workflow.mjs'
await main('revise', process.argv.slice(2))
