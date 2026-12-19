#!/usr/bin/env node
import { main } from '../../lib/images/workflow.mjs'
await main('lock', process.argv.slice(2))
