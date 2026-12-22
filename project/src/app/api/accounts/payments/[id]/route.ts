import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import {
  calculateInvoicePaymentStatus,
  reallocatePaymentAcrossInvoices,
} from "@/lib/accounts/invoicePayments";
import { requirePermission } from "@/lib/auth/requirePermission";
import { orgWhere } from "@/lib/tenant/prismaScope";
import { findOrgPayment } from "@/lib/tenant/findOrgPayment";
import { findOrgInvoiceByNumber } from "@/lib/tenant/findOrgPayment";
import { parseDateInputAsLocalDate } from "@/lib/noteFormats";
import {
  cleanupOrphanPaymentJournalEntriesAfterDelete,
  findJournalEntriesForPayment,
} from "@/lib/accounts/cleanupOrphanPaymentJournalEntries";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requirePermission(request, "view_revenue");
    if (auth.error) return auth.error;
    const session = auth.session;

    const { id } = await params;
    const paymentId = parseInt(id);

    if (isNaN(paymentId)) {
      return NextResponse.json(
        { success: false, message: "Invalid payment ID" },
        { status: 400 }
      );
    }

    const payment = await findOrgPayment(session, paymentId);

    if (!payment) {
      return NextResponse.json(
        { success: false, message: "Payment not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      payment: {
        id: payment.id,
        transactionType: payment.transactionType,
        category: payment.category,
        date: payment.date,
        amount: payment.amount,
        fromPartyType: payment.fromPartyType,
        fromCustomerId: payment.fromCustomerId,
        fromCustomer: payment.fromCustomer,
        toPartyType: payment.toPartyType,
        toVendorId: payment.toVendorId,
        toVendor: payment.toVendor,
        mode: payment.mode,
        reference: payment.reference,
        description: payment.description,
        invoice: payment.invoice,
      },
    });
  } catch (error) {
    console.error("Get payment error:", error);
    return NextResponse.json(
      { success: false, message: "Failed to fetch payment" },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requirePermission(request, "manage_billing");
    if (auth.error) return auth.error;
    const session = auth.session;

    const { id } = await params;
    const paymentId = parseInt(id);
    const body = await request.json();

    const existingPayment = await findOrgPayment(session, paymentId);

    if (!existingPayment) {
      return NextResponse.json(
        { success: false, message: "Payment not found" },
        { status: 404 }
      );
    }

    // Store old values for comparison
    const oldAmount = Number(existingPayment.amount) || 0;
    const oldDate = existingPayment.date;
    const oldDescription = existingPayment.description;
    const oldReference = existingPayment.reference;
    // Enforce unique reference number per organization if reference is provided
    if (body.reference && typeof body.reference === "string" && body.reference.trim() !== "") {
      const trimmedRef = body.reference.trim();
      const existingWithRef = await prisma.payment.findFirst({
        where: orgWhere(session, {
          reference: trimmedRef,
          id: { not: paymentId },
        }),
      });

      if (existingWithRef) {
        return NextResponse.json(
          {
            success: false,
            message: `A transaction with reference "${trimmedRef}" already exists (Transaction #${existingWithRef.id}). Reference number must be unique.`,
          },
          { status: 400 }
        );
      }
    }

    const nextRef =
      body.reference && typeof body.reference === "string" && body.reference.trim() !== ""
        ? body.reference.trim()
        : null;

    // Update the payment
    const updatedPayment = await prisma.payment.update({
      where: { id: paymentId },
      data: {
        transactionType: body.transactionType,
        category: body.category,
        date: body.date ? parseDateInputAsLocalDate(body.date) : existingPayment.date,
        amount: body.amount,
        fromPartyType: body.fromPartyType,
        fromCustomerId: body.fromCustomerId,
        toPartyType: body.toPartyType,
        toVendorId: body.toVendorId,
        mode: body.paymentMethod,
        reference: nextRef,
        description: body.description || null,
      },
    });

    // Update customer/vendor transactions for this payment (CREDIT rows only — never invoice DEBIT)
    try {
      const paymentReference = existingPayment.reference || `Payment-${paymentId}`;
      const newDate = body.date ? parseDateInputAsLocalDate(body.date) : existingPayment.date;
      const newAmountNum = Number(body.amount) || 0;
      const amountDelta = newAmountNum - oldAmount;

      // Customer paying us (INCOME): ledger line is CREDIT (not the shipment DEBIT)
      if (existingPayment.fromCustomerId && existingPayment.transactionType === "INCOME") {
        const customerTransaction = await prisma.customerTransaction.findFirst({
          where: orgWhere(session, {
            customerId: existingPayment.fromCustomerId,
            ...(existingPayment.invoice ? { invoice: existingPayment.invoice } : {}),
            reference: paymentReference,
            type: "CREDIT",
          }),
        });

        if (customerTransaction) {
          if (Math.abs(amountDelta) > 0.0001) {
            const cust = await prisma.customers.findFirst({
              where: orgWhere(session, { id: existingPayment.fromCustomerId }),
            });
            if (cust) {
              await prisma.customers.update({
                where: { id: cust.id },
                data: { currentBalance: (Number(cust.currentBalance) || 0) + amountDelta },
              });
            }
          }
          await prisma.customerTransaction.update({
            where: { id: customerTransaction.id },
            data: {
              amount: newAmountNum,
              reference: nextRef || customerTransaction.reference,
              description:
                body.description ||
                (existingPayment.invoice
                  ? `Payment for invoice ${existingPayment.invoice}`
                  : customerTransaction.description),
              createdAt: newDate,
            },
          });
          console.log(`Updated customer CREDIT transaction ${customerTransaction.id} for payment ${paymentId}`);
        }
      }

      // We pay vendor (EXPENSE): payment line is CREDIT (not the shipment/vendor DEBIT)
      if (existingPayment.toVendorId && existingPayment.transactionType === "EXPENSE") {
        const vendorTransaction = await prisma.vendorTransaction.findFirst({
          where: orgWhere(session, {
            vendorId: existingPayment.toVendorId,
            ...(existingPayment.invoice ? { invoice: existingPayment.invoice } : {}),
            reference: paymentReference,
            type: "CREDIT",
          }),
        });

        if (vendorTransaction) {
          if (Math.abs(amountDelta) > 0.0001) {
            const ven = await prisma.vendors.findFirst({
              where: orgWhere(session, { id: existingPayment.toVendorId }),
            });
            if (ven) {
              await prisma.vendors.update({
                where: { id: ven.id },
                data: { currentBalance: (Number(ven.currentBalance) || 0) - amountDelta },
              });
            }
          }
          await prisma.vendorTransaction.update({
            where: { id: vendorTransaction.id },
            data: {
              amount: newAmountNum,
              reference: nextRef || vendorTransaction.reference,
              description:
                body.description ||
                (existingPayment.invoice
                  ? `Payment for invoice ${existingPayment.invoice}`
                  : vendorTransaction.description),
              createdAt: newDate,
            },
          });
          console.log(`Updated vendor CREDIT transaction ${vendorTransaction.id} for payment ${paymentId}`);
        }
      }

      if (existingPayment.invoice) {
        await reallocatePaymentAcrossInvoices(
          prisma,
          session.organizationId,
          paymentId
        );
      }
    } catch (transactionError) {
      console.error("Error updating customer/vendor transactions:", transactionError);
    }

    // If updateJournalEntry flag is true, update the corresponding journal entry
    if (body.updateJournalEntry && body.debitAccountId && body.creditAccountId) {
      try {
        console.log(`Updating journal entry for payment ${paymentId}`);
        
        const paymentKey = `Payment-${paymentId}`;
        const journalEntries = await findJournalEntriesForPayment(session, {
          id: existingPayment.id,
          reference: existingPayment.reference,
          amount: existingPayment.amount,
          date: existingPayment.date,
          category: existingPayment.category,
          invoice: existingPayment.invoice,
        });
        const journalEntry = journalEntries[0]
          ? await prisma.journalEntry.findFirst({
              where: orgWhere(session, { id: journalEntries[0].id }),
            })
          : null;

        if (journalEntry) {
          console.log(`Found journal entry ${journalEntry.entryNumber} for payment ${paymentId}`);
          const userRef = body.reference ? ` (Ref: ${body.reference})` : "";
          
          // Update the journal entry — keep Payment-{id} as the stable reference
          await prisma.journalEntry.update({
            where: { id: journalEntry.id },
            data: {
              date: body.date ? parseDateInputAsLocalDate(body.date) : journalEntry.date,
              description: `Payment: ${body.category} - ${body.description || 'No description'}${userRef}`,
              reference: paymentKey,
              totalDebit: Number(body.amount),
              totalCredit: Number(body.amount),
            },
          });

          // Delete existing journal entry lines
          await prisma.journalEntryLine.deleteMany({
            where: { journalEntryId: journalEntry.id },
          });

          // Create new journal entry lines with updated accounts
          await Promise.all([
            // Debit line
            prisma.journalEntryLine.create({
              data: {
                journalEntryId: journalEntry.id,
                accountId: body.debitAccountId,
                debitAmount: Number(body.amount),
                creditAmount: 0,
                description: `Debit: ${body.category}`,
                reference: paymentKey
              }
            }),
            // Credit line
            prisma.journalEntryLine.create({
              data: {
                journalEntryId: journalEntry.id,
                accountId: body.creditAccountId,
                debitAmount: 0,
                creditAmount: Number(body.amount),
                description: `Credit: ${body.category}`,
                reference: paymentKey
              }
            })
          ]);

          console.log(`Updated journal entry ${journalEntry.entryNumber} with new accounts and amount`);
        } else {
          console.log(`No journal entry found for payment ${paymentId}`);
        }
      } catch (journalError) {
        console.error("Journal entry update error:", journalError);
        // Don't fail the payment update if journal entry update fails
      }
    }

    return NextResponse.json({
      success: true,
      message: "Payment updated successfully",
      data: updatedPayment,
    });
  } catch (error) {
    console.error("Update payment error:", error);
    return NextResponse.json(
      { success: false, message: "Failed to update payment" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requirePermission(request, "manage_billing");
    if (auth.error) return auth.error;
    const session = auth.session;

    const { id } = await params;
    const paymentId = parseInt(id);
    
    if (isNaN(paymentId)) {
      return NextResponse.json(
        { error: "Invalid payment ID" },
        { status: 400 }
      );
    }

    const body: { password: string } = await request.json();
    const { password } = body;

    if (!password) {
      return NextResponse.json(
        { error: "Password is required for deletion" },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
    });

    if (!user) {
      return NextResponse.json(
        { error: "User not found" },
        { status: 404 }
      );
    }

    const passwordMatch = await bcrypt.compare(password, user.password);
    
    if (!passwordMatch) {
      return NextResponse.json(
        { error: "Incorrect password" },
        { status: 401 }
      );
    }

    const payment = await findOrgPayment(session, paymentId);

    if (!payment) {
      return NextResponse.json(
        { error: "Payment not found" },
        { status: 404 }
      );
    }

    // Find any invoice allocations associated with this payment before deleting
    const existingAllocations = await prisma.paymentAllocation.findMany({
      where: { paymentId: payment.id },
      select: { invoiceId: true },
    });
    const allocatedInvoiceIds = Array.from(
      new Set(existingAllocations.map((a) => a.invoiceId))
    );

    // Delete customer/vendor transactions associated with this payment (CREDIT rows only — never invoice DEBIT)
    // and adjust party currentBalance accordingly.
    try {
      if (payment.fromCustomerId && payment.transactionType === "INCOME") {
        const customerTransactions = await prisma.customerTransaction.findMany({
          where: orgWhere(session, {
            customerId: payment.fromCustomerId,
            reference: payment.reference || `Payment-${payment.id}`,
            ...(payment.invoice ? { invoice: payment.invoice } : {}),
            type: "CREDIT",
          }),
        });

        let totalDeletedCredit = 0;
        for (const transaction of customerTransactions) {
          totalDeletedCredit += Number(transaction.amount) || 0;
          await prisma.customerTransaction.delete({
            where: { id: transaction.id },
          });
          console.log(`Deleted customer CREDIT transaction ${transaction.id}`);
        }

        // Also delete allocation transactions (excess payments allocated to other invoices)
        if (payment.invoice) {
          const allocationTransactions = await prisma.customerTransaction.findMany({
            where: orgWhere(session, {
              customerId: payment.fromCustomerId,
              reference: {
                startsWith: `CREDIT-${payment.invoice}`
              }
            }),
          });

          for (const transaction of allocationTransactions) {
            totalDeletedCredit += Number(transaction.amount) || 0;
            await prisma.customerTransaction.delete({
              where: { id: transaction.id }
            });
            console.log(`Deleted customer allocation transaction ${transaction.id}`);
          }
        }

        if (totalDeletedCredit > 0) {
          const cust = await prisma.customers.findFirst({
            where: orgWhere(session, { id: payment.fromCustomerId }),
          });
          if (cust) {
            await prisma.customers.update({
              where: { id: cust.id },
              data: { currentBalance: (Number(cust.currentBalance) || 0) - totalDeletedCredit },
            });
          }
        }
      }

      if (payment.toVendorId && payment.transactionType === "EXPENSE") {
        const refCandidates = [
          payment.reference?.trim(),
          `Payment-${payment.id}`,
          `PAY-${payment.id}`,
        ].filter((r): r is string => Boolean(r));
        const hasOtherPaymentWithSameRef = payment.reference?.trim()
          ? (await prisma.payment.count({
              where: orgWhere(session, {
                id: { not: payment.id },
                toVendorId: payment.toVendorId,
                reference: payment.reference.trim(),
              }),
            })) > 0
          : false;
        let vendorTransactions = payment.invoice
          ? await prisma.vendorTransaction.findMany({
              where: orgWhere(session, {
                vendorId: payment.toVendorId,
                reference: { in: refCandidates },
                invoice: payment.invoice,
                type: "CREDIT",
              }),
            })
          : [];
        if (vendorTransactions.length === 0 && !hasOtherPaymentWithSameRef) {
          vendorTransactions = await prisma.vendorTransaction.findMany({
            where: orgWhere(session, {
              vendorId: payment.toVendorId,
              reference: { in: refCandidates },
              type: "CREDIT",
            }),
          });
        }
        // If another Payment shares the exact same reference, only delete the single row matching this payment.
        if (hasOtherPaymentWithSameRef && vendorTransactions.length > 1) {
          const payAmt = Number(payment.amount) || 0;
          const payTime = payment.date ? new Date(payment.date).getTime() : 0;
          const exactAmt = vendorTransactions.filter(
            (t) => Math.abs((Number(t.amount) || 0) - payAmt) < 0.01
          );
          const pool = exactAmt.length > 0 ? exactAmt : vendorTransactions;
          pool.sort(
            (a, b) =>
              Math.abs(new Date(a.createdAt).getTime() - payTime) -
              Math.abs(new Date(b.createdAt).getTime() - payTime)
          );
          vendorTransactions = [pool[0]];
        }

        let totalDeletedVendorCredit = 0;
        for (const transaction of vendorTransactions) {
          totalDeletedVendorCredit += Number(transaction.amount) || 0;
          await prisma.vendorTransaction.delete({
            where: { id: transaction.id },
          });
          console.log(`Deleted vendor CREDIT transaction ${transaction.id}`);
        }

        // Also delete allocation transactions (excess payments allocated to other invoices)
        if (payment.invoice) {
          const allocationTransactions = await prisma.vendorTransaction.findMany({
            where: orgWhere(session, {
              vendorId: payment.toVendorId,
              reference: {
                startsWith: `CREDIT-${payment.invoice}`
              }
            }),
          });

          for (const transaction of allocationTransactions) {
            totalDeletedVendorCredit += Number(transaction.amount) || 0;
            await prisma.vendorTransaction.delete({
              where: { id: transaction.id }
            });
            console.log(`Deleted vendor allocation transaction ${transaction.id}`);
          }
        }

        if (totalDeletedVendorCredit > 0) {
          const ven = await prisma.vendors.findFirst({
            where: orgWhere(session, { id: payment.toVendorId }),
          });
          if (ven) {
            await prisma.vendors.update({
              where: { id: ven.id },
              data: { currentBalance: (Number(ven.currentBalance) || 0) + totalDeletedVendorCredit },
            });
          }
        }
      }
    } catch (transactionError) {
      console.error("Error deleting customer/vendor transactions:", transactionError);
    }

    // Delete linked journal entries + payment allocations + payment together, then sweep any leftover orphans
    try {
      const journalEntries = await findJournalEntriesForPayment(session, {
        id: payment.id,
        reference: payment.reference,
        amount: payment.amount,
        date: payment.date,
        category: payment.category,
        invoice: payment.invoice,
      });

      await prisma.$transaction(async (tx) => {
        if (journalEntries.length > 0) {
          const ids = journalEntries.map((e) => e.id);
          await tx.journalEntryLine.deleteMany({
            where: { journalEntryId: { in: ids } },
          });
          await tx.journalEntry.deleteMany({
            where: { id: { in: ids } },
          });
        }

        await tx.paymentAllocation.deleteMany({
          where: { paymentId },
        });

        await tx.payment.delete({
          where: { id: paymentId },
        });
      });

      // Broader sweep after delete (includes legacy shared bank-ref orphans)
      const orphansRemoved =
        await cleanupOrphanPaymentJournalEntriesAfterDelete(session);
      if (orphansRemoved > 0) {
        console.log(
          `Removed ${orphansRemoved} orphaned payment journal entr${orphansRemoved === 1 ? "y" : "ies"}`
        );
      }
    } catch (journalError) {
      console.error("Error deleting payment journal entry:", journalError);
      return NextResponse.json(
        {
          error:
            "Failed to delete payment journal entry. Payment was not deleted.",
        },
        { status: 500 }
      );
    }

    // Recalculate and update invoice status AFTER payment & allocations have been deleted
    try {
      const invoicesToRefresh = new Map<number, { id: number; invoiceNumber: string; totalAmount: any; shipmentId: number | null }>();
      if (payment.invoice) {
        const inv = await findOrgInvoiceByNumber(session, payment.invoice);
        if (inv) invoicesToRefresh.set(inv.id, inv as any);
      }
      if (allocatedInvoiceIds.length > 0) {
        const allocInvs = await prisma.invoice.findMany({
          where: orgWhere(session, { id: { in: allocatedInvoiceIds } }),
          select: { id: true, invoiceNumber: true, totalAmount: true, shipmentId: true },
        });
        for (const inv of allocInvs) {
          invoicesToRefresh.set(inv.id, inv);
        }
      }

      for (const inv of invoicesToRefresh.values()) {
        const paymentStatus = await calculateInvoicePaymentStatus(
          prisma,
          inv.invoiceNumber,
          Number(inv.totalAmount) || 0,
          session.organizationId,
          inv.id
        );
        await prisma.invoice.update({
          where: { id: inv.id },
          data: { status: paymentStatus.status },
        });
      }
    } catch (invoiceError) {
      console.error("Error updating invoice status after payment delete:", invoiceError);
    }

    return NextResponse.json({ 
      success: true, 
      message: "Payment deleted successfully" 
    });
  } catch (error) {
    console.error("Error deleting payment:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requirePermission(request, "manage_billing");
    if (auth.error) return auth.error;
    const session = auth.session;

    const { id } = await params;
    const paymentId = parseInt(id);
    const body = await request.json();

    if (isNaN(paymentId)) {
      return NextResponse.json(
        { success: false, message: "Invalid payment ID" },
        { status: 400 }
      );
    }

    const existingPayment = await findOrgPayment(session, paymentId);

    if (!existingPayment) {
      return NextResponse.json(
        { success: false, message: "Payment not found" },
        { status: 404 }
      );
    }

    // Only allow amount updates in PATCH method
    if (body.amount === undefined) {
      return NextResponse.json(
        { success: false, message: "Amount is required for update" },
        { status: 400 }
      );
    }

    const oldAmountNum = Number(existingPayment.amount) || 0;
    const newAmountNum = parseFloat(body.amount) || 0;
    const amountDelta = newAmountNum - oldAmountNum;

    // Update only the amount
    const updatedPayment = await prisma.payment.update({
      where: { id: paymentId },
      data: {
        amount: newAmountNum,
      },
    });

    // Sync linked customer/vendor CREDIT transaction and party currentBalance
    try {
      const paymentReference = existingPayment.reference || `Payment-${existingPayment.id}`;
      if (existingPayment.fromCustomerId && existingPayment.transactionType === "INCOME") {
        const customerTransaction = await prisma.customerTransaction.findFirst({
          where: orgWhere(session, {
            customerId: existingPayment.fromCustomerId,
            ...(existingPayment.invoice ? { invoice: existingPayment.invoice } : {}),
            reference: paymentReference,
            type: "CREDIT",
          }),
        });
        if (customerTransaction) {
          if (Math.abs(amountDelta) > 0.0001) {
            const cust = await prisma.customers.findFirst({
              where: orgWhere(session, { id: existingPayment.fromCustomerId }),
            });
            if (cust) {
              await prisma.customers.update({
                where: { id: cust.id },
                data: { currentBalance: (Number(cust.currentBalance) || 0) + amountDelta },
              });
            }
          }
          await prisma.customerTransaction.update({
            where: { id: customerTransaction.id },
            data: { amount: newAmountNum },
          });
        }
      }

      if (existingPayment.toVendorId && existingPayment.transactionType === "EXPENSE") {
        const vendorTransaction = await prisma.vendorTransaction.findFirst({
          where: orgWhere(session, {
            vendorId: existingPayment.toVendorId,
            ...(existingPayment.invoice ? { invoice: existingPayment.invoice } : {}),
            reference: paymentReference,
            type: "CREDIT",
          }),
        });
        if (vendorTransaction) {
          if (Math.abs(amountDelta) > 0.0001) {
            const ven = await prisma.vendors.findFirst({
              where: orgWhere(session, { id: existingPayment.toVendorId }),
            });
            if (ven) {
              await prisma.vendors.update({
                where: { id: ven.id },
                data: { currentBalance: (Number(ven.currentBalance) || 0) - amountDelta },
              });
            }
          }
          await prisma.vendorTransaction.update({
            where: { id: vendorTransaction.id },
            data: { amount: newAmountNum },
          });
        }
      }

      if (existingPayment.invoice) {
        await reallocatePaymentAcrossInvoices(
          prisma,
          session.organizationId,
          paymentId
        );
      }
    } catch (syncError) {
      console.error("Error syncing ledger on PATCH payment:", syncError);
    }

    // If updateJournalEntry flag is true, update the corresponding journal entry
    if (body.updateJournalEntry) {
      try {
        console.log(`Looking for journal entry for payment ${existingPayment.id}`);
        console.log(`Payment reference: ${existingPayment.reference}`);
        console.log(`Payment ID: ${existingPayment.id}`);
        
        const journalEntry = await prisma.journalEntry.findFirst({
          where: orgWhere(session, {
            OR: [
              { reference: existingPayment.reference },
              { reference: `Payment-${existingPayment.id}` }
            ]
          }),
        });

        if (journalEntry) {
          console.log(`Found journal entry ${journalEntry.entryNumber} for payment ${existingPayment.id}`);
          console.log(`Journal entry reference: ${journalEntry.reference}`);
          
          await prisma.journalEntry.update({
            where: { id: journalEntry.id },
            data: {
              totalDebit: newAmountNum,
              totalCredit: newAmountNum,
            },
          });

          const journalLines = await prisma.journalEntryLine.findMany({
            where: { journalEntryId: journalEntry.id },
          });

          console.log(`Found ${journalLines.length} journal entry lines`);

          for (const line of journalLines) {
            if (Number(line.debitAmount) > 0) {
              await prisma.journalEntryLine.update({
                where: { id: line.id },
                data: { debitAmount: newAmountNum },
              });
              console.log(`Updated debit line ${line.id} with amount ${body.amount}`);
            } else if (Number(line.creditAmount) > 0) {
              await prisma.journalEntryLine.update({
                where: { id: line.id },
                data: { creditAmount: newAmountNum },
              });
              console.log(`Updated credit line ${line.id} with amount ${body.amount}`);
            }
          }

          console.log(`Updated journal entry ${journalEntry.entryNumber} with new amount: ${body.amount}`);
        } else {
          console.log(`No journal entry found for payment ${existingPayment.id}`);
          
          // Let's also check what journal entries exist to help debug
          const allJournalEntries = await prisma.journalEntry.findMany({
            where: orgWhere(session),
            take: 10,
            orderBy: { createdAt: 'desc' }
          });
          console.log(`Recent journal entries:`, allJournalEntries.map(je => ({
            id: je.id,
            entryNumber: je.entryNumber,
            reference: je.reference,
            totalDebit: je.totalDebit,
            totalCredit: je.totalCredit
          })));
        }
      } catch (journalError) {
        console.error("Journal entry update error:", journalError);
        // Don't fail the payment update if journal entry update fails
      }
    }

    return NextResponse.json({
      success: true,
      message: "Payment amount updated successfully",
      payment: updatedPayment,
    });
  } catch (error) {
    console.error("PATCH payment error:", error);
    return NextResponse.json(
      { success: false, message: "Failed to update payment amount" },
      { status: 500 }
    );
  }
}
