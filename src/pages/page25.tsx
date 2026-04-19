import { format } from "date-fns";
import { clsx } from "clsx";
import { cva } from "class-variance-authority";
import { twMerge } from "tailwind-merge";
import { BarChart, Bar, XAxis, YAxis } from "recharts";
import { Activity, AlertCircle, ArrowRight, Bell, Check } from "lucide-react";
import * as Accordion from "@base-ui/react/accordion";
import { Button } from "@base-ui/react/button";
import { Dialog } from "@base-ui/react/dialog";
import { Checkbox } from "@base-ui/react/checkbox";
import { Menu } from "@base-ui/react/menu";
import { Select } from "@base-ui/react/select";
import { Tabs } from "@base-ui/react/tabs";
import { Tooltip } from "@base-ui/react/tooltip";
import { Switch } from "@base-ui/react/switch";
import JsonView from "react-json-view-lite";

const cn = (...inputs: (string | undefined)[]) => twMerge(clsx(inputs));
const variant = cva("px-4 py-2", { variants: { size: { sm: "text-sm", lg: "text-lg" } } });

const data = Array.from({ length: 20 }, (_, i) => ({ name: `Item ${i}`, value: Math.random() * 100 }));

export default function Page25() {
  return (
    <div className={cn('p-4', variant({ size: 'sm' }))}>
      <Activity size={24} />
      <AlertCircle size={24} />
      <ArrowRight size={24} />
      <Bell size={24} />
      <Check size={24} />
      <p>Page 25: {format(new Date(), 'PPpp')}</p>
      <JsonView data={{ page: 25 }} />
      <BarChart width={400} height={200} data={data}>
        <XAxis dataKey='name' />
        <YAxis />
        <Bar dataKey='value' fill='#8884d8' />
      </BarChart>
    </div>
  );
}
