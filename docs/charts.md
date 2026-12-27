# Charts

| Entry | Charts |
| --- | --- |
| `@aurimasniekis/ts-x-ui/charts` | `BarChart`, `Donut`, `Gauge`, `MeterBar`, `Heatmap`, `Sparkline`: HTML and SVG |
| `@aurimasniekis/ts-x-ui/charts-time` | `TimeChart`: a canvas (uPlot), for thousands of points |

Import `TimeChart` from its own entry so that pages without it do not load uPlot.

```tsx
<TimeChart
  title="Traffic"
  unit="MB"
  times={times} // ms
  series={[{ label: 'In', values: received, kind: 'area' }, { label: 'Out', values: sent }]}
  thresholds={[{ value: 80, label: 'Limit' }]}
  annotations={[{ at: deployedAt, label: 'Deployed' }]}
  syncKey="host"
  loading={query.isPending} error={query.error} onRetry={query.refetch} busy={query.isPlaceholderData}
/>

<BarChart
  title="Runs a day"
  data={days.map((d) => ({ key: d.date, label: d.short, value: { ok: d.ok, failed: d.failed } }))}
  series={[{ key: 'ok', label: 'Succeeded', color: 'success' }, { key: 'failed', label: 'Failed', color: 'danger' }]}
/>
```

## Rules the charts keep

- One y axis. Another unit gets a chart of its own; `syncKey` moves the cursors of both together, and zooms them together.
- Series take `chart-1` to `chart-7` in that order. Past seven they are "other": use `foldOther`, or fewer series. Give a thing the same colour in every chart. `success`, `warning` and `danger` are for states.
- `null` is a gap, not 0.
- Every number can be read without a mouse and without colours: the arrow keys move a cursor, and a button shows the numbers as a table. Some of the light theme's colours are under 3:1 on white, so leave the table on (`tableView`) unless the numbers stand beside the chart.

## TimeChart

- `kind`: `line`, `area`, `bars`, `step`, or `band` for an edge that `bands` fills between.
- Dragging zooms, a double click or "Reset zoom" goes back; `+`, `-` and `0` do the same by keyboard. `zoom` and `onZoomChange` control it, for example to ask for finer data. `zoomable={false}` turns it off.
- `range` shows a period even where there is no data.
- Times follow the [time zone](application.md#time-zone), or the chart's `timeZone`: the labels and the places of the ticks, so that days start at midnight there, also when the clocks change. Without a zone both follow the browser's own. Over more than two days, ticks less than a day apart show the date at the start of a day and the time elsewhere. In a browser that cannot name its zone, and with none set, uPlot places the ticks and over more than two days each shows its date. The tooltip and the table name a zone that is not the browser's. A `formatTime` or `formatTick` of your own takes its place, and gets milliseconds; `formatTimeTick(ms, spanMs, zone)` is the default tick.
- A threshold does not stretch the axis. Set `yMax` when it has to be in view.
- `renderTooltip`, `renderLegend`, `options` (the options of uPlot before they are used) and `onPlot` (its instance) are there for what is missing.
- Colours are read at the chart's own element, so a chart in a nested theme takes that theme's, and it is drawn again when the theme changes.

It needs uPlot's stylesheet, which comes with the library's `tailwind.css`.

## Your own chart

`ChartFrame` gives a plot of your own the title, legend, states and table; `ChartTooltip`, `ChartLegend`, `niceScale`, `seriesColor` and `cssColor` do the rest.
