import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SetterInbox } from "./SetterInbox";
import { PlaybookForm } from "./PlaybookForm";
import { TrainingPanel } from "./TrainingPanel";
import { PlaygroundPanel } from "./PlaygroundPanel";
import { DashboardPanel } from "./DashboardPanel";
import { ReadinessPanel } from "./ReadinessPanel";
import { AutomationLevel } from "./AutomationLevel";
import type { SetterDraftRef } from "./api";

export function AISetterTab({ clientId, onUseDraft }: { clientId?: string; onUseDraft: (ref: SetterDraftRef, text: string, senderUsername: string | null) => void }) {
  return (
    <>
    <AutomationLevel clientId={clientId} />
    <Tabs defaultValue="inbox">
      <TabsList className="h-8">
        <TabsTrigger value="dashboard" className="text-xs" data-testid="setter-tab-dashboard">Dashboard</TabsTrigger>
        <TabsTrigger value="inbox" className="text-xs" data-testid="setter-tab-inbox">Inbox</TabsTrigger>
        <TabsTrigger value="readiness" className="text-xs" data-testid="setter-tab-readiness">Readiness</TabsTrigger>
        <TabsTrigger value="playbook" className="text-xs" data-testid="setter-tab-playbook">Playbook</TabsTrigger>
        <TabsTrigger value="training" className="text-xs" data-testid="setter-tab-training">Training</TabsTrigger>
        <TabsTrigger value="playground" className="text-xs" data-testid="setter-tab-playground">Playground</TabsTrigger>
      </TabsList>
      <TabsContent value="dashboard" className="mt-4"><DashboardPanel clientId={clientId} /></TabsContent>
      <TabsContent value="inbox" className="mt-4"><SetterInbox clientId={clientId} onUseDraft={onUseDraft} /></TabsContent>
      <TabsContent value="readiness" className="mt-4"><ReadinessPanel clientId={clientId} /></TabsContent>
      <TabsContent value="playbook" className="mt-4"><PlaybookForm clientId={clientId} /></TabsContent>
      <TabsContent value="training" className="mt-4"><TrainingPanel clientId={clientId} /></TabsContent>
      <TabsContent value="playground" className="mt-4"><PlaygroundPanel clientId={clientId} /></TabsContent>
    </Tabs>
    </>
  );
}
