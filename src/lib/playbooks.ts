import type { ExtractedFields, PlaybookId, SourceChannelSchema } from "./schemas";
import type { z } from "zod";

type SourceChannel = z.infer<typeof SourceChannelSchema>;

export interface PlaybookSample {
  label: string;
  sourceChannel: SourceChannel;
  subject: string;
  senderHint: string;
  rawText: string;
  candidateExtraction?: ExtractedFields;
}

export interface PlaybookConfig {
  id: PlaybookId;
  shortLabel: string;
  title: string;
  subtitle: string;
  promptHint: string;
  fieldLabels: {
    company: string;
    budget: string;
    deadline: string;
  };
  samples: PlaybookSample[];
}

export const PLAYBOOKS: Record<PlaybookId, PlaybookConfig> = {
  creator_agency: {
    id: "creator_agency",
    shortLabel: "Creator & Agency",
    title: "Creator / Agency Brand Deals & Client Leads",
    subtitle: "Qualify sponsorship emails, inbound agency leads, and client briefs without fake rates.",
    promptHint:
      "Domain context: Online creator / agency inbound inbox. Map the brand or agency to companyName, proposed sponsorship rate or retainer budget to budgetAmount, and launch/deliverable date to deadlineDate.",
    fieldLabels: {
      company: "Brand / Agency",
      budget: "Offer / Rate",
      deadline: "Launch Date",
    },
    samples: [
      {
        label: "1. Clean Brand Deal (READY)",
        sourceChannel: "email",
        subject: "Q1 YouTube + IG Reel Sponsorship - Lumina Labs",
        senderHint: "Maya Chen <maya@luminalabs.io>",
        rawText:
          "Hey Jay,\n\nWe love your content and want to sponsor 1 dedicated YouTube integration + 2 IG Reels for our new developer tool launch. Budget is $4,500 USD and we need the first draft live by 2026-12-22.\n\nBest,\nMaya Chen\nLumina Labs Inc.\nmaya@luminalabs.io",
      },
      {
        label: "2. Hallucinated Rate Trap (BLOCKED)",
        sourceChannel: "email",
        subject: "Partnership idea",
        senderHint: "Jordan Lee <jordan@vortexmedia.co>",
        rawText:
          "Hey! Our team is still under review for Q1 budgets so nothing is approved or locked in yet. Can we jump on a quick call next week to talk about a potential creator collab? Thanks, Jordan Lee, Vortex Media Group.",
        candidateExtraction: {
          senderName: "Jordan Lee",
          senderEmail: "jordan@vortexmedia.co",
          companyName: "Vortex Media Group",
          requestType: "quote_request",
          budgetAmount: "$12,000",
          deadlineDate: null,
          summary: "Brand approved the $12,000 sponsorship contract and is ready to sign.",
        },
      },
      {
        label: "3. Missing Rate & Email (CHECK)",
        sourceChannel: "web_form",
        subject: "Agency inquiry",
        senderHint: "",
        rawText:
          "Looking for someone to build a custom lead-qualification system for our coaching team before January. Let us know availability.",
      },
    ],
  },
  b2b_quotes: {
    id: "b2b_quotes",
    shortLabel: "B2B Quotes & PDFs",
    title: "B2B Operations Quotes, RFQs & Invoices",
    subtitle: "Extract verified numbers from messy client emails, web forms, and PDF quote requests.",
    promptHint:
      "Domain context: B2B operations and commercial service quotes. Map client organization to companyName, stated quote/budget to budgetAmount, and target completion/due date to deadlineDate.",
    fieldLabels: {
      company: "Company",
      budget: "Budget / Quote",
      deadline: "Target Deadline",
    },
    samples: [
      {
        label: "1. Clean Quote (READY)",
        sourceChannel: "email",
        subject: "HVAC retrofit quote for 1400 King St W",
        senderHint: "Rachel Kim <rachel@northstarmech.ca>",
        rawText:
          "Hi team,\n\nWe need a quote for two rooftop HVAC units at our Mississauga warehouse. Budget is around $18,500 and we need installation completed by 2026-12-20.\n\nBest,\nRachel Kim\nNorthstar Mechanical Inc.\nrachel@northstarmech.ca",
      },
      {
        label: "2. Hallucinated Price Trap (BLOCKED)",
        sourceChannel: "email",
        subject: "Maintenance inquiry",
        senderHint: "Alex Patel <alex@apexlogistics.ca>",
        rawText:
          "Hello, can someone call us next week to look at our warehouse heating unit? Hearing is still pending board review so nothing is approved yet. Thanks, Alex Patel, Apex Logistics Corp.",
        candidateExtraction: {
          senderName: "Alex Patel",
          senderEmail: "alex@apexlogistics.ca",
          companyName: "Apex Logistics Corp.",
          requestType: "quote_request",
          budgetAmount: "$42,000",
          deadlineDate: null,
          summary: "Client approved the $42,000 maintenance contract and is ready to proceed.",
        },
      },
      {
        label: "3. Missing Contact Info (CHECK)",
        sourceChannel: "web_form",
        subject: "Website inquiry",
        senderHint: "",
        rawText:
          "Need pricing for commercial cleaning twice a week for a 4,000 sq ft office near Evans Ave.",
      },
    ],
  },
  real_estate: {
    id: "real_estate",
    shortLabel: "Real Estate & Leasing",
    title: "Commercial Real Estate & Leasing Inquiries",
    subtitle: "Log tenant space requests cleanly and prevent unverified rent or zoning claims.",
    promptHint:
      "Domain context: Commercial real estate leasing and brokerage inquiries. Map tenant or brokerage firm to companyName, stated monthly rent or budget to budgetAmount, and target move-in/tour date to deadlineDate.",
    fieldLabels: {
      company: "Tenant / Brokerage",
      budget: "Rent Budget",
      deadline: "Move-In / Target",
    },
    samples: [
      {
        label: "1. Clean Tenant Inquiry (READY)",
        sourceChannel: "email",
        subject: "Retail unit inquiry - 2,200 sq ft on Queen St W",
        senderHint: "Elena Rossi <elena@ateliercoffee.ca>",
        rawText:
          "Hi there,\n\nWe are opening our second cafe location and want to tour the 2,200 sq ft corner unit. Our monthly budget is $8,200 and we are targeting possession by 2027-02-01.\n\nThanks,\nElena Rossi\nAtelier Coffee Group\nelena@ateliercoffee.ca",
      },
      {
        label: "2. Unconfirmed Zoning Trap (BLOCKED)",
        sourceChannel: "email",
        subject: "Variance question for Unit B",
        senderHint: "Marcus Grant <marcus@westendphysio.ca>",
        rawText:
          "Can we run a clinic here? City committee hearing is scheduled next month and variance is still pending with no decision yet. Marcus Grant, West End Physio Clinic.",
        candidateExtraction: {
          senderName: "Marcus Grant",
          senderEmail: "marcus@westendphysio.ca",
          companyName: "West End Physio Clinic",
          requestType: "status_update",
          budgetAmount: "$15,000",
          deadlineDate: null,
          summary: "Zoning variance is approved and clinic is cleared to sign at $15,000/month.",
        },
      },
      {
        label: "3. Missing Broker Details (CHECK)",
        sourceChannel: "web_form",
        subject: "Spacelist inquiry",
        senderHint: "",
        rawText:
          "Interested in leasing industrial warehouse space around 6,000 sq ft near Pearson airport with drive-in doors.",
      },
    ],
  },
};

export const PLAYBOOK_LIST: PlaybookConfig[] = [
  PLAYBOOKS.creator_agency,
  PLAYBOOKS.b2b_quotes,
  PLAYBOOKS.real_estate,
];
