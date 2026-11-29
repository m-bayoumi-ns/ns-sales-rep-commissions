"use client";

import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@/i18n/routing";
import type { Adjustment } from "@/lib/commissions/engine";
import { ROLES, type Role } from "@/lib/commissions/schema";
import { formatCompactCurrency, formatNumber } from "@/lib/format";

export function isRoleKey(key: Adjustment["key"]): key is Role {
  return (ROLES as readonly string[]).includes(key);
}

/** Label of a management-role commission row in the statement. */
export function useRoleLabel() {
  const t = useTranslations("cm.build");
  return (role: Role) => t(role);
}

/** How the role commission was worked out: the team's tiers, or the department target / percentage. */
export function RoleBreakdown({ item, className }: { item: Adjustment; className?: string }) {
  const t = useTranslations("cm.build");
  const locale = useLocale() as Locale;
  const role = item.role;
  if (!role) return null;
  const money = (value: number | null | undefined) => formatCompactCurrency(value ?? 0, locale);

  if (role.role === "teamLeader") {
    const tiers = (role.tiers ?? []).filter((tier) => tier.rate > 0);
    return (
      <span className={className}>
        <span className="block">{role.teamSize ? t("roleTeam", { count: role.teamSize, sales: money(role.sales) }) : t("roleTeamEmpty")}</span>
        {role.teamSize
          ? tiers.map((tier, index) => (
              <span key={index} className="block">
                {t("roleTier", {
                  range: tier.to == null ? t("roleRangeOpen", { from: formatNumber(tier.from) }) : t("roleRange", { from: formatNumber(tier.from), to: formatNumber(tier.to) }),
                  rate: formatNumber(tier.rate),
                  sales: money(tier.sales),
                  commission: formatNumber(tier.commission),
                })}
              </span>
            ))
          : null}
      </span>
    );
  }
  if (role.role === "deptManager") {
    const text =
      role.target == null || role.target <= 0
        ? t("roleDeptNoTarget")
        : role.targetMet
          ? t("roleDeptMet", { sales: money(role.sales), target: money(role.target), fixed: formatNumber(role.fixed ?? 0), pct: formatNumber(role.overPct ?? 0), excess: money(role.excess) })
          : t("roleDeptNeeded", { sales: money(role.sales), target: money(role.target) });
    return <span className={className}>{text}</span>;
  }
  if (role.role === "salesCollections") {
    const pct = (value: number | null | undefined) => (value == null ? "—" : `${formatNumber(Math.round(value * 10) / 10)}%`);
    const part = (kind: "Sales" | "Collections", value: number | null | undefined, step: { index: number; amount: number } | undefined) =>
      value == null
        ? t(kind === "Sales" ? "roleStaffSalesNoTarget" : "roleStaffCollectionsNoSales")
        : step && step.index >= 0
          ? t(`roleStaff${kind}`, { pct: pct(value), tier: step.index + 1, amount: formatNumber(step.amount) })
          : t(`roleStaff${kind}None`, { pct: pct(value) });
    return (
      <span className={className}>
        <span className="block">{part("Sales", role.salesPct, role.salesStep)}</span>
        <span className="block">{part("Collections", role.collectionPct, role.collectionStep)}</span>
      </span>
    );
  }
  return <span className={className}>{t("roleDeputy", { pct: formatNumber(role.pct ?? 0), sales: money(role.sales) })}</span>;
}
