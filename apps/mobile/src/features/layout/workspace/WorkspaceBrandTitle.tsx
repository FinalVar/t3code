import { use } from "react";

import { CompactBrandTitle } from "../../../components/CompactBrandTitle";
import { FloatingBarContext } from "../../../components/ui/FloatingBar";
import { WorkspaceConnectionTitle } from "../../home/WorkspaceConnectionTitle";

/** The title of a workspace list tab: the brand and the connection status. */
export function WorkspaceBrandTitle(props: {
  readonly accessibilityLabel: string;
  readonly onOpenEnvironments: () => void;
}) {
  // A floating bar sets the title on a capsule of glass that hugs it, so it takes its own width
  // rather than the row's.
  const floating = use(FloatingBarContext);
  return (
    <WorkspaceConnectionTitle
      grow={!floating}
      onPress={props.onOpenEnvironments}
      brand={
        <CompactBrandTitle
          allowFontScaling={false}
          accessibilityLabel={props.accessibilityLabel}
          fit={!floating}
        />
      }
    />
  );
}
