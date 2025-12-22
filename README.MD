# Amber × Enphase Zero-Export Switcher (TypeScript + AWS)

<img src="doc/images/amber-and-enphase-logos.png" width="500" />

Inspired by the excellent work of [Amber Enphase Zero Export Switcher Tool](https://github.com/ZimbiX/amber-enphase-zero-export-switcher-tool?tab=readme-ov-file).

This implementation is written in TypeScript and deployed to AWS as a single-file Lambda, scheduled to run via EventBridge Scheduler. It automatically toggles your battery-less [Enphase](https://enphase.com/) grid profile to prevent exporting when [Amber Electric](https://www.amber.com.au/) feed-in prices are negative.

Avoid getting charged for exporting during negative price events.

## Motivation

After multiple attempts, I couldn’t get the [Amber Enphase Zero Export Switcher Tool](https://github.com/ZimbiX/amber-enphase-zero-export-switcher-tool?tab=readme-ov-file) to work. Both Enphase support and my solar installer confirmed that adding another grid profile is not possible.

Having requested DIY installer access via the [Enphase Service Manager](https://enlighten.enphaseenergy.com/), I discovered that the Grid Profile can be changed through the Service Manager interface. The main challenge was implementing programmatic authentication. Once authenticated, it was straightforward to inspect the API requests and replicate them programmatically.

<img src="doc/images/service-manager.png" width="500" />

## How it works

- Fetch current import/export prices from Amber.
- Decide whether exporting “costs” you (negative FiT).
- Set Enphase grid profile to zero-export when it’s costly; otherwise restore normal export.
- The Enphase grid profile is cached in DynamoDB to minimize unnecessary API calls.
- Runs every 15 minutes between 9:00–17:00 Australia/Sydney time. Enphase takes a long time to apply grid profile change. Longer intervals allows time for Enphase to change the rid profile.
- [Adjust the battery reserve level to 100% at the same time you switch to the 0 export grid profile](https://github.com/ZimbiX/amber-enphase-zero-export-switcher-tool/issues/1). Immediately change it back to the normal reserve level.

## Tesla battery reserve

If the Tesla battery is not fully charge, when Enphase grid profile is changed to zero export. Enphase stops charging the battery and starts to power the house using the battery. To avoid this, Telsa battery's reserve needs to be changed to 100%. After it is fully charged change it back to its original value.

Telsa provides fleet-api access the Telsa powerwall.

1. Create a Tesla developer account
1. Create a new app
   1. Add url

## Architecture

- Lambda (Node 20, CJS handler `index.handler`) bundled via esbuild to `dist/index.js`.
- EventBridge Scheduler with timezone set to Australia/Sydney.
- Pulumi TypeScript stack under `infra/` provisions IAM, Lambda, and schedule.

## Prerequisites

- Node 20+, npm
- Pulumi CLI installed and logged in
- AWS credentials configured for your target account/region

## Setup

1. Install dependencies

```bash
npm i
cd infra && npm i && cd ..
```

2. Configure environment
   Create `.env` from the example and fill values:

```ini
AMBER_TOKEN=
AMBER_SITE_ID=
ENPHASE_EMAIL=
ENPHASE_PASSWORD=
ENPHASE_SYSTEM_ID=
ENPHASE_SERIAL_NUMBER=
ENPHASE_PART_NUMBER=
ENPHASE_GRID_PROFILE_NAME_ZERO_EXPORT_ID=
ENPHASE_GRID_PROFILE_NAME_NORMAL_EXPORT_ID=
```

3. Build Lambda bundle

```bash
npm run build   # outputs dist/index.js with exported handler
```

4. Configure Pulumi

```bash
cd infra
pulumi stack init prod            # or: pulumi stack select prod
pulumi config set aws:region ap-southeast-2

# Map .env values into Pulumi config (UPPERCASE keys)
sh scripts/set-pulumi-config-from-env.sh

# verify config
pulumi config
```

5. Deploy

```bash
pulumi up
```

Outputs:

```bash
pulumi stack output functionName
pulumi stack output scheduleArn
```

## Local run

```bash
npm run start
```

## Updating

```bash
npm run build
cd infra && pulumi up
```

## Teardown

```bash
cd infra
pulumi destroy
```

## Notes / Troubleshooting

- If your shell complains about stack names (zsh globbing), quote them: `pulumi up --stack 'prod'`.
- If IAM permission errors occur, ensure the Scheduler role has `lambda:InvokeFunction` on the function (managed by Pulumi in `infra/index.ts`).
- The schedule uses EventBridge Scheduler with `scheduleExpressionTimezone: "Australia/Sydney"` and `cron(0/10 10-16 ? * * *)`.
- Lint/format:

```bash
npm run lint
npm run format
```

# not charging battery

There is no reason why it is not charging the battery. Amber says it is powering home via the battery. It should be in consuming model to charge the battery.

To force charge, manual control to charge battery and switch it off again.

There is still charging time in the day, weather is good.
minimise grid charging

if it is charging from grid,
reduce reserve to 20%

# when it is slow charging

max is 5kW slow is 1.5kw

there is room to charge faster [good weather, still have time in the day]
manually force to charge.

monitor wait until its charging the battery at 5kw
stop the manual charge.

when it is charging the battery from grid when there is solar
it should be in self consuming mode.

# bad state

Charging from the gride at expensive rates
Power from the grid when there is energy from the battery.
send consume battery does not work
discharge battery [at least it is not costing money]
stop to see if it stop using the grid.
it doesn't work. consume battery still charges from the grid.
Not charging when there is solar
Not charging faster when there is extra solar
Export solar when there is negative charge.
Not selling when the rates are good.

Time based control must be off

# Charging the battery at 5kW

Use amber graphql to charge battery.
It will start to charge from the grid and adjust itself until solar
kicks in. Charge from grid should be zero.

When to stop, 90%, end of the day, it is charging from the grid.
STOP when it is charging from the grid. 0.1kW is okay, when the price is cheap.

#

Not charging from solar, solar is doing 0, using the battery only.
send charge battery command.
The problem is the solar is not generating enough power so it is charging from grid.

Cloudy day

On cloudy days, solar don't generate enough to export. So there is no need to set enphase to zero export.


    			"powerState": "OFF_GRID_FROM_SOLAR",
    			"powerStateDescription": "The grid looks pretty stable right now, so the most important job of your solar and battery is to support your home.",
    			"powerStateAction": "SOLAR_TO_HOUSE",
    			"powerStateActionTitle": "Powering your home",
    			"powerStateActionDescription": "Powering your home using solar and your battery.",
