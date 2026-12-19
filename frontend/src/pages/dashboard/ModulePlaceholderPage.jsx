import { useAuth } from "../../hooks/useAuth";
import { Card, CardBody, CardHeader } from "../../components/ui/Card";

export function ModulePlaceholderPage({ title, description }) {
  const { user } = useAuth();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          {title}
        </h1>
        <p className="mt-1 text-sm text-slate-500">{description}</p>
      </div>

      <Card>
        <CardHeader
          title="Workspace Ready"
          subtitle={`Signed in as ${user?.full_name || "User"} (${user?.role || "member"})`}
        />
        <CardBody>
          <p className="text-sm text-slate-600">
            Authentication, role-based navigation, and layout scaffolding are active.
            Feature screens for this module will be implemented in the next task.
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
