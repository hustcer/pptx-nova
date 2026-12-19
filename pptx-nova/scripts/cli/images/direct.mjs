#!/usr/bin/env node
import { main } from '../../lib/images/workflow.mjs'
await main('direct', process.argv.slice(2))
