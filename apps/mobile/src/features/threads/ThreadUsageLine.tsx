import { useGT } from "gt-react-native";

import { AppText as Text } from "../../components/ui/AppText";
import type { ThreadUsage } from "./thread-usage";

/** One muted line: context in use, then what each quota window has left. */
export function ThreadUsageLine(props: { readonly usage: ThreadUsage }) {
  const gt = useGT();
  const { contextPercent, remaining } = props.usage;
  const parts = [
    ...(contextPercent === null
      ? []
      : [gt`Context ${{ percent: `${Math.round(contextPercent)}%` }}`]),
    ...remaining.map(({ kind, percent }) => {
      const left = `${Math.round(percent)}%`;
      return kind === "session"
        ? gt`Session ${{ left }} left`
        : kind === "weekly"
          ? gt`Week ${{ left }} left`
          : gt`Month ${{ left }} left`;
    }),
  ];
  return (
    <Text className="px-3 pb-1.5 text-xs text-foreground-muted" numberOfLines={1}>
      {parts.join(" · ")}
    </Text>
  );
}
