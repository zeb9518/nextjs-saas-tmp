import { can, guard } from "@/server/workspace";
import { Page } from "@/components/manage";
import { WorkForm, WorkSubmit } from "@/components/work-form";
import { ContentSection } from "@/features/settings/components/content-section";
import { FieldInput } from "@/components/validated-form";
import { Label } from "@/components/ui/label";
export default async function Settings() {
  const title = "团队设置",
    c = await guard("settings"),
    t = c.team;

  return (
    <Page title={title} desc="管理团队的基本信息。">
      <ContentSection title="团队资料" desc="此名称会显示在所有成员的团队切换菜单中。">
        <WorkForm team={t} op="rename" className="space-y-6">
          <Label className="grid gap-2">
            团队名称
            <FieldInput
              name="name"
              data-required="请输入团队名称"
              disabled={!can(c, "rename")}
              defaultValue={c.teamName}
              maxLength={64}
              required
            />
          </Label>
          {can(c, "rename") && <WorkSubmit>保存更改</WorkSubmit>}
        </WorkForm>
      </ContentSection>
    </Page>
  );
}
