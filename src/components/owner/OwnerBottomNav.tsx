"use client";

import Link from "next/link";
import { BookOpen, CalendarDays, ClipboardList } from "lucide-react";

const SHOW_STORE_GUIDE_TAB = process.env.NEXT_PUBLIC_ENABLE_STORE_GUIDE_TAB !== "false";

interface OwnerBottomNavProps {
  active: "today" | "history" | "guide";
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
        {SHOW_STORE_GUIDE_TAB && (
          <Link
            href="/guide"
            id="nav-owner-guide"
            className={`owner-nav-link ${active === "guide" ? "active" : ""}`}
          >
            <BookOpen size={24} strokeWidth={active === "guide" ? 2.4 : 1.9} />
            <span>매장 수첩</span>
          </Link>
        )}
      </div>
    </nav>
  );
}
