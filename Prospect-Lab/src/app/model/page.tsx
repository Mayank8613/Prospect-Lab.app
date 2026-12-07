import { ModelDashboard } from "@/components/model-dashboard";

export const metadata = {
  title: "Model Card · Prospect Lab",
  description: "Walk-forward evaluation and feature importance for the NCAA→NBA prospect model.",
};

export default function ModelPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="mb-8 max-w-2xl">
        <div className="text-xs uppercase tracking-[0.22em] text-court">Model Card</div>
        <h1 className="mt-2 font-display text-4xl tracking-wide">Prospect model card</h1>
        <p className="mt-3 text-muted-foreground">
          Multi-output Ridge on standardized college features, evaluated walk-forward by first NBA
          season year — the evaluation style interviewers expect.
        </p>
      </div>
      <ModelDashboard />
    </div>
  );
}
