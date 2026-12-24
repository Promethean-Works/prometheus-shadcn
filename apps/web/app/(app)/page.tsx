"use client"

import { Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis } from "recharts"

import { APP } from "@/lib/app"
import { Badge } from "@workspace/ui/components/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import {
  ChartContainer,
  ChartTooltipContent,
} from "@workspace/ui/components/chart"
import { HardDriveDownloadIcon } from "lucide-react"
import { MemoryStickIcon } from "lucide-react"
import { NetworkIcon } from "lucide-react"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"

const statCards = [
  {
    title: "Apps",
    value: "124",
    change: "+12%",
    icon: <MemoryStickIcon className="size-5" />,
  },
  {
    title: "Disk",
    value: "48 GB",
    change: "+8%",
    icon: <HardDriveDownloadIcon className="size-5" />,
  },
  {
    title: "Network",
    value: "1.2 MB/s",
    change: "-4%",
    icon: <NetworkIcon className="size-5" />,
  },
  {
    title: "Users",
    value: "42",
    change: "+21%",
    icon: <MemoryStickIcon className="size-5" />,
  },
]

const activityData = [
  { name: "Mon", cpu: 12, net: 300 },
  { name: "Tue", cpu: 19, net: 500 },
  { name: "Wed", cpu: 8, net: 350 },
  { name: "Thu", cpu: 24, net: 420 },
  { name: "Fri", cpu: 16, net: 600 },
  { name: "Sat", cpu: 10, net: 280 },
  { name: "Sun", cpu: 22, net: 480 },
]

const activityConfig = {
  cpu: { label: "CPU (%)", color: "hsl(var(--chart-1))" },
  net: { label: "Network (KB/s)", color: "hsl(var(--chart-2))" },
}

const recentActivity = [
  { time: "10:14", event: "Container started", target: "web-1", status: "ok" },
  { time: "09:52", event: "Disk usage warning", target: "storage-0", status: "warn" },
  { time: "09:31", event: "Deploy finished", target: "app-2", status: "ok" },
  { time: "08:44", event: "Auth failure", target: "auth", status: "err" },
  { time: "07:12", event: "Backup completed", target: "files", status: "ok" },
]

export default function DashboardPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <p className="text-muted-foreground">
          {APP.description}
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3 lg:grid-cols-4">
        {statCards.map((card) => (
          <Card key={card.title}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">{card.title}</CardTitle>
              <CardTitle className="text-lg font-bold">{card.value}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 mt-2">
              <div className="flex items-baseline gap-1 text-muted-foreground text-sm">
                <span className="font-medium">{card.change}</span>
                <span>vs. last week</span>
              </div>
              {card.icon}
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="col-span-full lg:col-span-2">
          <CardHeader>
            <CardTitle>Activity</CardTitle>
            <CardDescription>CPU and network over the last 7 days.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <ChartContainer config={activityConfig} className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={activityData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="name" />
                  <Tooltip content={<ChartTooltipContent />} />
                  <Legend />
                  <Area
                    type="monotone"
                    dataKey="cpu"
                    stroke="var(--chart-1)"
                    fill="var(--chart-1)"
                  />
                  <Area
                    type="monotone"
                    dataKey="net"
                    stroke="var(--chart-2)"
                    fill="var(--chart-2)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </ChartContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent activity</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 overflow-hidden">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Time</TableHead>
                    <TableHead>Event</TableHead>
                    <TableHead>Target</TableHead>
                    <TableHead className="text-right">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recentActivity.map((row) => (
                    <TableRow key={row.time}>
                      <TableCell>{row.time}</TableCell>
                      <TableCell>{row.event}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {row.target}
                      </TableCell>
                      <TableCell className="text-right">
                        <Badge
                          variant={
                            row.status === "ok"
                              ? "secondary"
                              : row.status === "warn"
                                ? "destructive"
                                : "destructive"
                          }
                        >
                          {row.status.toUpperCase()}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
