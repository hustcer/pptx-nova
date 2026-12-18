#!/usr/bin/env node
import { main } from '../../lib/images/workflow.mjs'
await main('review', process.argv.slice(2))
