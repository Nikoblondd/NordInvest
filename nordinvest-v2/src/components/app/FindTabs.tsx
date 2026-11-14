"use client";

import { Radar, Search, TrendingDown } from "lucide-react";
import { TabList, Tab } from "@astryxdesign/core/TabList";
import { Badge } from "@astryxdesign/core/Badge";
import { Icon } from "@astryxdesign/core/Icon";

/* The halves of Find boliger: search the market now, homes under market value, or let agents do it. */
export function FindTabs({ active, fresh }: { active: "soeg" | "under" | "agenter"; fresh: number }) {
  return (
    <div className="mt-5" data-tour="agents">
      <TabList value={active} onChange={() => {}} hasDivider>
        <Tab value="soeg" label="Søg i markedet" href="/app/find" icon={<Icon icon={Search} />} />
        <Tab value="under" label="Under markedsværdi" href="/app/find/under" icon={<Icon icon={TrendingDown} />} />
        <Tab value="agenter" label="Søgeagenter" href="/app/find/agenter" icon={<Icon icon={Radar} />} endContent={fresh > 0 ? <Badge variant="info" label={fresh} /> : undefined} />
      </TabList>
    </div>
  );
}
