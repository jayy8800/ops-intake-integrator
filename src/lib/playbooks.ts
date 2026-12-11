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
    shortLabel: "Creator & Talent Agencies",
    title: "Creator & Talent Management Brand Deals",
    subtitle:
      "Verify brand deal rates, deliverables, usage rights, and go-live dates before they hit your roster tracker.",
    promptHint:
      "Domain context: Boutique creator and talent management agency inbox. Map the brand or PR agency to companyName, proposed sponsorship gross rate to budgetAmount, and draft or go-live date to deadlineDate.",
    fieldLabels: {
      company: "Brand / PR Agency",
      budget: "Gross Offer",
      deadline: "Go-Live / Draft Date",
    },
    samples: [
      {
        label: "Clean Brand Deal",
        sourceChannel: "email",
        subject: "Q1 Campaign Brief - 1 YouTube + 2 IG Stories (Lumina Skin)",
        senderHint: "Maya Chen <maya@luminaskin.co>",
        rawText:
          "Hi team,\n\nWe would love to book your creator for 1 dedicated YouTube integration + 2 IG Stories with 60-day paid usage rights for our Q1 serum launch. Gross offer is $4,500 USD (Net 30) and we need the first draft live by 2026-12-22.\n\nBest,\nMaya Chen\nLumina Skin Co.\nmaya@luminaskin.co",
      },
      {
        label: "Hallucinated Rate Trap",
        sourceChannel: "email",
        subject: "Q1 Creator Partnership Idea",
        senderHint: "Jordan Lee <jordan@vortexmedia.co>",
        rawText:
          "Hey! Our brand team is still under review for Q1 budgets so nothing is approved or locked in yet, and we have not set a rate. Can we jump on a quick call next week to explore a potential creator collab? Thanks, Jordan Lee, Vortex Media Group.",
        candidateExtraction: {
          senderName: "Jordan Lee",
          senderEmail: "jordan@vortexmedia.co",
          companyName: "Vortex Media Group",
          requestType: "quote_request",
          budgetAmount: "$12,000",
          deadlineDate: null,
          summary:
            "Brand approved the $12,000 sponsorship contract with 90-day exclusivity and is ready to sign.",
        },
      },
      {
        label: "Exclusivity & AI Clause Risk",
        sourceChannel: "email",
        subject: "Q1 Serum Launch - 2 TikToks + 1 IG Reel (Glow Botanics)",
        senderHint: "Chloe Park <chloe@glowbotanics.co>",
        rawText:
          "Hi team,\n\nGlow Botanics would love to book 2 TikTok videos + 1 IG Reel for our January serum drop. Gross offer is $6,500 USD (Net 60) with 30-day skincare exclusivity and perpetual paid usage rights including AI likeness rights by 2027-01-10.\n\nBest,\nChloe Park\nGlow Botanics\nchloe@glowbotanics.co",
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
        label: "Clean Quote",
        sourceChannel: "email",
        subject: "HVAC retrofit quote for 1400 King St W",
        senderHint: "Rachel Kim <rachel@northstarmech.ca>",
        rawText:
          "Hi team,\n\nWe need a quote for two rooftop HVAC units at our Mississauga warehouse. Budget is around $18,500 and we need installation completed by 2026-12-20.\n\nBest,\nRachel Kim\nNorthstar Mechanical Inc.\nrachel@northstarmech.ca",
      },
      {
        label: "Hallucinated Price Trap",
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
        label: "Missing Contact Info",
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
        label: "Clean Tenant Inquiry",
        sourceChannel: "email",
        subject: "Retail unit inquiry - 2,200 sq ft on Queen St W",
        senderHint: "Elena Rossi <elena@ateliercoffee.ca>",
        rawText:
          "Hi there,\n\nWe are opening our second cafe location and want to tour the 2,200 sq ft corner unit. Our monthly budget is $8,200 and we are targeting possession by 2027-02-01.\n\nThanks,\nElena Rossi\nAtelier Coffee Group\nelena@ateliercoffee.ca",
      },
      {
        label: "Unconfirmed Zoning Trap",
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
        label: "Missing Broker Details",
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
