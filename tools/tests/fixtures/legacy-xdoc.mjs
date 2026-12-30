// Exercise the delivery gate's built-in package checks for pre-validate runtimes.
if (process.argv[2] !== 'schema') throw Error('Expected xdoc schema')
console.log(
  JSON.stringify({
    schemaVersion: 'cli-agent/v1',
    version: 'fixture',
    commands: { pptx: { subcommands: { inspect: {}, apply: {} } } },
  }),
)
