import asyncio
import re
import dns.asyncresolver
from email_validator import validate_email, EmailNotValidError
from typing import Dict, Any, List, Optional


class IntelligenceService:
    """
    Multi-signal email & domain intelligence engine.
    Combines DNS analysis (MX, SPF, DMARC, DKIM hints),
    pattern heuristics, and a structured scoring rubric
    to produce outreach-quality scores with actionable insights.
    """

    def __init__(self):
        self.resolver = dns.asyncresolver.Resolver(configure=False)
        self.resolver.nameservers = ["8.8.8.8", "1.1.1.1", "9.9.9.9"]
        self.resolver.timeout = 6
        self.resolver.lifetime = 8

    # ── DNS helpers ─────────────────────────────────────────

    async def _resolve_safe(self, domain: str, rtype: str) -> List[str]:
        """Resolve a DNS record type; return empty list on any failure."""
        try:
            answers = await self.resolver.resolve(domain, rtype)
            return [str(r) for r in answers]
        except Exception:
            return []

    async def _get_mx_records(self, domain: str) -> List[str]:
        try:
            answers = await self.resolver.resolve(domain, "MX")
            return sorted(
                [str(r.exchange).rstrip(".").lower() for r in answers],
                key=lambda x: x
            )
        except Exception:
            return []

    async def _get_spf(self, domain: str) -> Optional[str]:
        records = await self._resolve_safe(domain, "TXT")
        for r in records:
            if "v=spf1" in r.lower():
                return r.strip('"')
        return None

    async def _get_dmarc(self, domain: str) -> Optional[str]:
        records = await self._resolve_safe(f"_dmarc.{domain}", "TXT")
        for r in records:
            if "v=dmarc1" in r.lower():
                return r.strip('"')
        return None

    async def _get_dkim_hint(self, domain: str) -> bool:
        """Check common DKIM selectors to see if DKIM is configured."""
        selectors = ["google", "mail", "default", "smtp", "k1", "selector1", "selector2"]
        for sel in selectors:
            records = await self._resolve_safe(f"{sel}._domainkey.{domain}", "TXT")
            if records:
                return True
        return False

    async def _is_catch_all(self, domain: str, mx_records: List[str]) -> bool:
        """
        Heuristic catch-all detection: domains using generic provider
        MX patterns OR domains with a single wildcard-style MX.
        True catch-all SMTP probing requires an SMTP connection — we use
        DNS-level signals as a proxy here.
        """
        if not mx_records:
            return False
        mx_str = " ".join(mx_records)
        # Providers known to accept all addresses (common catch-all configs)
        catch_all_patterns = [
            r"\.protection\.outlook\.com",   # MS365 often catch-all
            r"aspmx\d*\.",                   # Google – usually not catch-all
        ]
        # If only outlook (and no individual mailbox evidence), flag as uncertain
        is_ms365 = re.search(r"protection\.outlook\.com", mx_str) is not None
        is_google = re.search(r"aspmx.*google\.com", mx_str) is not None
        # Google Workspace rarely catch-all; MS365 tenants sometimes are
        return is_ms365 and not is_google

    # ── Provider detection ───────────────────────────────────

    def _detect_provider(self, mx_records: List[str]) -> str:
        if not mx_records:
            return "No Mail Server"
        mx_str = " ".join(mx_records).lower()
        if "google.com" in mx_str or "googlemail.com" in mx_str:
            return "Google Workspace"
        if "outlook.com" in mx_str or "protection.outlook" in mx_str:
            return "Microsoft 365"
        if "zoho" in mx_str:
            return "Zoho Mail"
        if "amazonses" in mx_str or "amazonaws" in mx_str:
            return "Amazon SES"
        if "protonmail" in mx_str:
            return "ProtonMail"
        if "mimecast" in mx_str:
            return "Mimecast (Enterprise)"
        if "messagelabs" in mx_str or "symantec" in mx_str:
            return "Symantec Cloud"
        if "sendgrid" in mx_str:
            return "SendGrid"
        if "mailgun" in mx_str:
            return "Mailgun"
        return "Custom Mail Server"

    # ── Local-part analysis ──────────────────────────────────

    def _classify_local_part(self, local: str) -> Dict[str, Any]:
        local = local.lower().strip()

        ROLE_ACCOUNTS = {
            "info", "contact", "support", "admin", "sales", "hello", "team",
            "marketing", "billing", "finance", "hr", "jobs", "careers",
            "noreply", "no-reply", "donotreply", "newsletter", "abuse",
            "postmaster", "webmaster", "help", "service", "feedback",
            "press", "media", "legal", "privacy", "security", "enquiries",
            "enquiry", "office", "mail", "accounts", "invoice", "invoices",
        }

        FOUNDER_SIGNALS = {
            "ceo", "founder", "cofounder", "co-founder", "cto", "coo",
            "president", "owner", "director", "gm", "partner",
        }

        PERSONAL_NAME_PATTERN = re.compile(
            r"^([a-z]+)[\.\-_]([a-z]+)(\d{0,4})?$"  # firstname.lastname
        )
        INITIAL_PATTERN = re.compile(
            r"^([a-z]{1})[\.\-_]([a-z]{2,20})$"  # j.smith
        )

        if local in ROLE_ACCOUNTS:
            return {"type": "role", "signal": "generic_alias", "score_mod": -55}

        if any(sig in local for sig in FOUNDER_SIGNALS):
            return {"type": "executive", "signal": "c_level_keyword", "score_mod": +15}

        if PERSONAL_NAME_PATTERN.match(local) or INITIAL_PATTERN.match(local):
            return {"type": "personal", "signal": "named_individual", "score_mod": +10}

        if re.match(r"^[a-z]{2,15}$", local):
            # Short single-word — could be a first name or a role
            return {"type": "ambiguous", "signal": "short_word", "score_mod": +2}

        return {"type": "unknown", "signal": "non_standard_format", "score_mod": -10}

    # ── Domain health scoring ────────────────────────────────

    def _score_domain_health(
        self,
        spf: Optional[str],
        dmarc: Optional[str],
        dkim: bool,
        mx_count: int,
    ) -> Dict[str, Any]:
        score = 0
        details = []

        if mx_count > 0:
            score += 30
            details.append(f"{mx_count} MX record(s)")
        else:
            return {"label": "Critical — No MX", "score": 0, "details": ["No mail server"]}

        if spf:
            score += 25
            if "-all" in spf:
                details.append("SPF strict")
            elif "~all" in spf:
                details.append("SPF soft-fail")
            else:
                details.append("SPF present")
        else:
            details.append("No SPF")

        if dmarc:
            score += 30
            if "p=reject" in dmarc:
                details.append("DMARC enforced (reject)")
            elif "p=quarantine" in dmarc:
                details.append("DMARC quarantine")
            else:
                details.append("DMARC monitoring")
        else:
            details.append("No DMARC")

        if dkim:
            score += 15
            details.append("DKIM detected")

        label = (
            "Excellent" if score >= 85 else
            "Good" if score >= 60 else
            "Fair" if score >= 35 else
            "Poor"
        )
        return {"label": label, "score": score, "details": details}

    def _parse_dmarc_policy(self, dmarc: Optional[str]) -> str:
        if not dmarc:
            return "None"
        if "p=reject" in dmarc:
            return "Enforced (reject)"
        if "p=quarantine" in dmarc:
            return "Quarantine"
        if "p=none" in dmarc:
            return "Monitoring (none)"
        return "Present"

    # ── Main analysis pipeline ───────────────────────────────

    async def analyze_target(self, query: str) -> Dict[str, Any]:
        query = query.strip()
        is_email = "@" in query

        if is_email:
            # 1. Syntax validation
            try:
                valid = validate_email(query, check_deliverability=False)
                email = valid.normalized
                domain = valid.domain
                local_part = valid.local_part.lower()
            except EmailNotValidError as e:
                return {
                    "score": 0,
                    "prediction": "Invalid Syntax",
                    "validation": "Invalid",
                    "domain_health": "Unknown",
                    "dmarc": "N/A",
                    "provider": "N/A",
                    "mx_records": [],
                    "insight": f"Email address failed syntax validation: {str(e)}.",
                }

            # 2. Parallel DNS gather
            mx_records, spf, dmarc_raw, dkim = await asyncio.gather(
                self._get_mx_records(domain),
                self._get_spf(domain),
                self._get_dmarc(domain),
                self._get_dkim_hint(domain),
            )

            # 3. No MX → will bounce
            if not mx_records:
                return {
                    "score": 5,
                    "prediction": "Will Bounce",
                    "validation": "No MX Records",
                    "domain_health": "Critical — No MX",
                    "dmarc": "None",
                    "provider": "None",
                    "mx_records": [],
                    "insight": (
                        f"The domain '{domain}' has no mail exchange (MX) records. "
                        "Any email sent here will hard-bounce immediately."
                    ),
                }

            # 4. Gather signals
            provider = self._detect_provider(mx_records)
            health = self._score_domain_health(spf, dmarc_raw, dkim, len(mx_records))
            local_info = self._classify_local_part(local_part)
            catch_all = await self._is_catch_all(domain, mx_records)
            dmarc_policy = self._parse_dmarc_policy(dmarc_raw)

            # 5. Composite score
            base_score = 50
            # Domain health contribution (up to +35)
            base_score += int(health["score"] * 0.35)
            # Local-part signal
            base_score += local_info["score_mod"]
            # Catch-all penalty
            if catch_all:
                base_score -= 18
            # Clamp
            score = max(2, min(99, base_score))

            # 6. Prediction label
            if local_info["type"] == "role":
                prediction = "Do Not Contact"
                validation = "Role Account"
            elif catch_all:
                prediction = "Uncertain — Catch-all"
                validation = "Catch-all Domain"
            elif local_info["type"] == "executive":
                prediction = "Highly Responsive"
                validation = "Valid — Executive"
            elif local_info["type"] == "personal":
                prediction = "Good Candidate"
                validation = "Valid — Personal"
            else:
                prediction = "Moderate Likelihood" if score >= 50 else "Low Priority"
                validation = "Valid" if score >= 40 else "Uncertain"

            # 7. Insight text
            health_summary = ", ".join(health["details"])
            if local_info["type"] == "role":
                insight = (
                    f"'{local_part}@' is a generic role alias — not a personal inbox. "
                    f"It is likely filtered or unmonitored. Domain uses {provider} "
                    f"({health_summary}). Find a named contact instead."
                )
            elif catch_all:
                insight = (
                    f"Domain '{domain}' appears to accept all addresses (catch-all configuration on {provider}). "
                    f"The email won't bounce, but inbox delivery to '{local_part}' is not guaranteed. "
                    f"DMARC: {dmarc_policy}. Pursue a named contact via LinkedIn in parallel."
                )
            elif local_info["type"] == "executive":
                insight = (
                    f"Executive or C-level pattern detected in '{local_part}'. "
                    f"Domain uses {provider} with {health_summary}. "
                    f"DMARC policy is {dmarc_policy}. High probability of the recipient reading "
                    f"short, direct, personalised pitches — keep under 80 words."
                )
            elif local_info["type"] == "personal":
                insight = (
                    f"Named individual detected ('{local_part}'). "
                    f"Domain uses {provider} with {health_summary}. "
                    f"DMARC: {dmarc_policy}. "
                    f"Standard employee account — good deliverability. "
                    f"Personalise your opening line around their role or company."
                )
            else:
                insight = (
                    f"Email pattern '{local_part}@{domain}' is non-standard. "
                    f"Provider: {provider}. Domain health: {health['label']} ({health_summary}). "
                    f"DMARC: {dmarc_policy}. Treat as medium-risk — verify via LinkedIn before sending."
                )

            return {
                "score": score,
                "prediction": prediction,
                "validation": validation,
                "domain_health": health["label"],
                "dmarc": dmarc_policy,
                "provider": provider,
                "mx_records": mx_records[:3],  # return top 3 for display
                "insight": insight,
            }

        else:
            # ── Domain-only analysis ──
            domain = query.lower().strip().lstrip("https://").lstrip("http://").split("/")[0]

            mx_records, spf, dmarc_raw, dkim = await asyncio.gather(
                self._get_mx_records(domain),
                self._get_spf(domain),
                self._get_dmarc(domain),
                self._get_dkim_hint(domain),
            )

            provider = self._detect_provider(mx_records)
            health = self._score_domain_health(spf, dmarc_raw, dkim, len(mx_records))
            dmarc_policy = self._parse_dmarc_policy(dmarc_raw)

            if not mx_records:
                return {
                    "score": 8,
                    "prediction": "No Email Infrastructure",
                    "validation": "No MX Records",
                    "domain_health": "Critical",
                    "dmarc": "None",
                    "provider": "None",
                    "mx_records": [],
                    "insight": (
                        f"'{domain}' has no MX records. The domain does not accept email at all. "
                        "Do not attempt email outreach — look for contact via web form or social."
                    ),
                }

            score = max(10, min(95, 40 + int(health["score"] * 0.55)))
            health_summary = ", ".join(health["details"])

            return {
                "score": score,
                "prediction": "Good ABM Target" if score >= 65 else "Moderate Target",
                "validation": "Domain Active",
                "domain_health": health["label"],
                "dmarc": dmarc_policy,
                "provider": provider,
                "mx_records": mx_records[:3],
                "insight": (
                    f"Domain '{domain}' actively uses {provider} for email. "
                    f"Infrastructure: {health_summary}. DMARC: {dmarc_policy}. "
                    f"{'Strong candidate for account-based marketing — look up named contacts.' if score >= 65 else 'Deliverability is uncertain — verify individual contacts before outreach.'}"
                ),
            }


intelligence_service = IntelligenceService()
