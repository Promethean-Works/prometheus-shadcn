"use client"

import { useAppearance } from "@/components/settings/appearance-provider"
import { BASES, CHARTS, FONTS, RADII, THEMES } from "@/lib/appearance"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@workspace/ui/components/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@workspace/ui/components/select"
import { Switch } from "@workspace/ui/components/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@workspace/ui/components/tabs"

export default function SettingsPage() {
  const { appearance, setAppearance } = useAppearance()

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">Settings</h1>
        <p className="text-muted-foreground">Appearance and other preferences.</p>
      </div>

      <Tabs defaultValue="appearance" className="w-full max-w-xl">
        <TabsList className="w-full">
          <TabsTrigger value="appearance">Appearance</TabsTrigger>
        </TabsList>
        <TabsContent value="appearance" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Theme</CardTitle>
              <CardDescription>
                Switch the base color, theme, chart color, radius and fonts used across
                the app.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Mode</label>
                <div className="flex items-center gap-4">
                  <Switch
                    checked={appearance.mode !== "dark"}
                    onCheckedChange={(v) =>
                      setAppearance({ ...appearance, mode: v ? "light" : "dark" })
                    }
                  />
                  <span className="text-sm text-muted-foreground">{appearance.mode}</span>
                </div>
              </div>
              <SelectField
                label="Base color"
                value={appearance.base_color}
                items={BASES.map((b) => b.id)}
                onChange={(v) =>
                  setAppearance({ ...appearance, base_color: v, theme: v, chart_color: v })
                }
              />
              <SelectField
                label="Theme"
                value={appearance.theme}
                items={THEMES.map((t) => t.id)}
                onChange={(v) => setAppearance({ ...appearance, theme: v })}
              />
              <SelectField
                label="Chart color"
                value={appearance.chart_color}
                items={CHARTS.map((c) => c.id)}
                onChange={(v) => setAppearance({ ...appearance, chart_color: v })}
              />
              <SelectField
                label="Radius"
                value={appearance.radius}
                items={RADII.map((r) => r.id)}
                onChange={(v) => setAppearance({ ...appearance, radius: v })}
              />
              <SelectField
                label="Font"
                value={appearance.font}
                items={FONTS}
                onChange={(v) => setAppearance({ ...appearance, font: v })}
              />
              <SelectField
                label="Heading font"
                value={appearance.font_heading}
                items={["inherit", ...FONTS]}
                onChange={(v) => setAppearance({ ...appearance, font_heading: v })}
              />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}

function SelectField({
  label,
  value,
  items,
  onChange,
}: {
  label: string
  value: string
  items: string[]
  onChange: (v: string) => void
}) {
  return (
    <div className="space-y-2">
      <label className="text-sm font-medium">{label}</label>
      <Select onValueChange={(v) => onChange(v ?? value)} defaultValue={value}>
        <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item} value={item}>{item}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
