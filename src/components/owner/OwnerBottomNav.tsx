"use client";

import Link from "next/link";
import { ClipboardList, CalendarDays } from "lucide-react";

interface OwnerBottomNavProps {
  active: "today" | "history";
}

export function OwnerBottomNav({ active }: OwnerBottomNavProps) {
  return (
    <nav className="owner-bottom-nav" aria-label="아래 메뉴">
      <div className="owner-bottom-nav-inner">
        <Link
          href="/"
          id="nav-owner-today"
          className={`owner-nav-link ${active === "today" ? "active" : ""}`}
        >
          <ClipboardList size={24} strokeWidth={active === "today" ? 2.4 : 1.9} />
          <span>오늘 발주</span>
        </Link>
        <Link
          href="/history"
          id="nav-owner-history"
          className={`owner-nav-link ${active === "history" ? "active" : ""}`}
        >
          <CalendarDays size={24} strokeWidth={active === "history" ? 2.4 : 1.9} />
          <span>지난 기록</span>
        </Link>
      </div>
    </nav>
  );
}
