const LibraryBook = require('../models/LibraryBook');
const LibraryCategory = require('../models/LibraryCategory');
const BookIssue = require('../models/BookIssue');
const Student = require('../models/Student');
const Teacher = require('../models/Teacher');
const { ROLES } = require('../constants/roles');
const {
  isValidObjectId,
  escapeRegex,
  getPagination,
  paginationMeta,
  handleMongooseError,
} = require('../utils/schoolScope');
const { roundMoney } = require('../utils/feeUtils');
const {
  resolvePart10SchoolId,
  getTeacherForUser,
  getAuthorizedStudentsForUser,
  computeLibraryFine,
} = require('../utils/part10Scope');

const ISSUE_POPULATE = [
  { path: 'bookId', select: 'title author isbn accessionNumber category shelfLocation availableCopies totalCopies' },
  { path: 'borrowerId', select: 'firstName lastName admissionNumber employeeId classId sectionId department' },
  { path: 'issuedBy', select: 'fullName' },
  { path: 'returnedTo', select: 'fullName' },
];

// ----- Categories -----
async function listCategories(req, res) {
  try {
    const scope = resolvePart10SchoolId(req);
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    const categories = await LibraryCategory.find({ schoolId: scope.schoolId }).sort({ name: 1 });
    return res.status(200).json({ success: true, data: categories });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load library categories.' });
  }
}

async function createCategory(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, { allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN] });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    const { name, description } = req.body || {};
    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Category name is required.' });
    }

    const cat = await LibraryCategory.create({
      name: String(name).trim(),
      description: String(description || '').trim(),
      schoolId: scope.schoolId,
      isActive: true,
    });
    return res.status(201).json({ success: true, message: 'Category created.', data: cat });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'A category with this name already exists.');
    if (handled) return handled;
    return res.status(500).json({ success: false, message: 'Failed to create category.' });
  }
}

// ----- Books -----
async function createBook(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, { allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN] });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    const {
      title, author, isbn, publisher, edition, category, categoryId,
      language, publicationYear, accessionNumber, totalCopies, shelfLocation, description,
    } = req.body || {};

    if (!title || !author || !category || !accessionNumber) {
      return res.status(400).json({
        success: false,
        message: 'title, author, category, and accessionNumber are required.',
      });
    }

    const copies = Number(totalCopies);
    if (!Number.isInteger(copies) || copies < 1) {
      return res.status(400).json({ success: false, message: 'totalCopies must be a positive integer.' });
    }

    const book = await LibraryBook.create({
      title: String(title).trim(),
      author: String(author).trim(),
      isbn: String(isbn || '').trim().toUpperCase(),
      publisher: String(publisher || '').trim(),
      edition: String(edition || '').trim(),
      category: String(category).trim(),
      categoryId: isValidObjectId(String(categoryId || '')) ? categoryId : null,
      language: String(language || 'English').trim(),
      publicationYear: publicationYear ? Number(publicationYear) : null,
      accessionNumber: String(accessionNumber).trim().toUpperCase(),
      totalCopies: copies,
      availableCopies: copies,
      shelfLocation: String(shelfLocation || '').trim(),
      description: String(description || '').trim(),
      schoolId: scope.schoolId,
      status: 'active',
    });

    return res.status(201).json({ success: true, message: 'Book added to library.', data: book });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'A book with this accession number already exists in the school.');
    if (handled) return handled;
    return res.status(500).json({ success: false, message: 'Failed to add book.' });
  }
}

async function listBooks(req, res) {
  try {
    const scope = resolvePart10SchoolId(req);
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    const filter = { schoolId: scope.schoolId };
    if (req.query.status && LibraryBook.STATUSES.includes(req.query.status)) {
      filter.status = req.query.status;
    } else if (req.query.includeInactive !== 'true') {
      filter.status = 'active';
    }
    if (req.query.category) {
      filter.category = new RegExp(`^${escapeRegex(req.query.category.trim())}$`, 'i');
    }
    if (req.query.availableOnly === 'true') {
      filter.availableCopies = { $gt: 0 };
    }
    if (req.query.search) {
      const rx = new RegExp(escapeRegex(req.query.search.trim()), 'i');
      filter.$or = [
        { title: rx },
        { author: rx },
        { isbn: rx },
        { category: rx },
        { accessionNumber: rx },
      ];
    }

    const { page, limit, skip } = getPagination(req.query);
    const sortMap = {
      title_asc: { title: 1 },
      title_desc: { title: -1 },
      author_asc: { author: 1 },
      newest: { createdAt: -1 },
    };
    const sort = sortMap[req.query.sort] || { title: 1 };

    const [books, total] = await Promise.all([
      LibraryBook.find(filter).sort(sort).skip(skip).limit(limit),
      LibraryBook.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      data: books,
      pagination: paginationMeta(total, page, limit, books.length),
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load library books.' });
  }
}

async function getBookById(req, res) {
  try {
    const scope = resolvePart10SchoolId(req);
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid book ID.' });
    }

    const book = await LibraryBook.findOne({ _id: req.params.id, schoolId: scope.schoolId });
    if (!book) return res.status(404).json({ success: false, message: 'Book not found.' });

    return res.status(200).json({ success: true, data: book });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load book details.' });
  }
}

async function updateBook(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, { allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN] });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid book ID.' });
    }

    const book = await LibraryBook.findOne({ _id: req.params.id, schoolId: scope.schoolId });
    if (!book) return res.status(404).json({ success: false, message: 'Book not found.' });

    const {
      title, author, isbn, publisher, edition, category, categoryId,
      language, publicationYear, totalCopies, shelfLocation, description, status,
    } = req.body || {};

    if (totalCopies !== undefined) {
      const nextTotal = Number(totalCopies);
      const issuedCopies = Math.max(0, book.totalCopies - book.availableCopies);
      if (!Number.isInteger(nextTotal) || nextTotal < issuedCopies) {
        return res.status(400).json({
          success: false,
          message: `totalCopies cannot be less than currently issued copies (${issuedCopies}).`,
        });
      }
      book.totalCopies = nextTotal;
      book.availableCopies = nextTotal - issuedCopies;
    }

    if (title !== undefined) book.title = String(title).trim();
    if (author !== undefined) book.author = String(author).trim();
    if (isbn !== undefined) book.isbn = String(isbn).trim().toUpperCase();
    if (publisher !== undefined) book.publisher = String(publisher).trim();
    if (edition !== undefined) book.edition = String(edition).trim();
    if (category !== undefined) book.category = String(category).trim();
    if (categoryId !== undefined) book.categoryId = isValidObjectId(String(categoryId || '')) ? categoryId : null;
    if (language !== undefined) book.language = String(language).trim();
    if (publicationYear !== undefined) book.publicationYear = publicationYear ? Number(publicationYear) : null;
    if (shelfLocation !== undefined) book.shelfLocation = String(shelfLocation).trim();
    if (description !== undefined) book.description = String(description).trim();
    if (status && LibraryBook.STATUSES.includes(status)) book.status = status;

    await book.save();
    return res.status(200).json({ success: true, message: 'Book updated successfully.', data: book });
  } catch (err) {
    const handled = handleMongooseError(res, err, 'A book with this accession number already exists.');
    if (handled) return handled;
    return res.status(500).json({ success: false, message: 'Failed to update book.' });
  }
}

async function deleteBook(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, { allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN] });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid book ID.' });
    }

    // Soft deactivate so borrowing history is never lost
    const book = await LibraryBook.findOneAndUpdate(
      { _id: req.params.id, schoolId: scope.schoolId },
      { $set: { status: 'inactive' } },
      { new: true }
    );
    if (!book) return res.status(404).json({ success: false, message: 'Book not found.' });

    return res.status(200).json({
      success: true,
      message: 'Book deactivated (borrowing history preserved).',
      data: book,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to deactivate book.' });
  }
}

// ----- Issues & Returns (Atomic inventory updates!) -----
async function issueBook(req, res) {
  let decrementedBookId = null;
  let schoolIdRef = null;
  try {
    const scope = resolvePart10SchoolId(req, { allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN] });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });
    schoolIdRef = scope.schoolId;

    const {
      bookId, borrowerId, borrowerType, issueDate, dueDate,
      dailyFineAmount, maxFineAmount, maxRenewals, remarks,
    } = req.body || {};

    if (!isValidObjectId(String(bookId || '')) || !isValidObjectId(String(borrowerId || ''))) {
      return res.status(400).json({ success: false, message: 'Valid bookId and borrowerId are required.' });
    }
    if (!BookIssue.BORROWER_TYPES.includes(borrowerType)) {
      return res.status(400).json({ success: false, message: 'borrowerType must be "student" or "teacher".' });
    }

    const iDate = issueDate ? new Date(issueDate) : new Date();
    const dDate = dueDate ? new Date(dueDate) : new Date(iDate.getTime() + 14 * 24 * 60 * 60 * 1000);
    if (Number.isNaN(iDate.getTime()) || Number.isNaN(dDate.getTime()) || dDate < iDate) {
      return res.status(400).json({ success: false, message: 'Valid issueDate and dueDate (due >= issue) are required.' });
    }

    const borrower = borrowerType === 'teacher'
      ? await Teacher.findOne({ _id: borrowerId, schoolId: scope.schoolId, status: { $ne: 'Archived' } })
      : await Student.findOne({ _id: borrowerId, schoolId: scope.schoolId, isDeleted: false });

    if (!borrower) {
      return res.status(404).json({ success: false, message: `${borrowerType} not found in this school.` });
    }

    // Prevent duplicate active issue of the exact same book to the same borrower
    const existingActive = await BookIssue.findOne({
      schoolId: scope.schoolId,
      bookId,
      borrowerId,
      status: { $in: ['issued', 'overdue'] },
    });
    if (existingActive) {
      return res.status(409).json({
        success: false,
        message: 'This borrower already has an active copy of this book issued.',
      });
    }

    // Atomic conditional decrement prevents race condition on the last available copy
    const book = await LibraryBook.findOneAndUpdate(
      { _id: bookId, schoolId: scope.schoolId, status: 'active', availableCopies: { $gt: 0 } },
      { $inc: { availableCopies: -1 } },
      { new: true }
    );
    if (!book) {
      const exists = await LibraryBook.findOne({ _id: bookId, schoolId: scope.schoolId });
      if (!exists) return res.status(404).json({ success: false, message: 'Book not found in this school.' });
      if (exists.status !== 'active') return res.status(409).json({ success: false, message: 'Book is inactive and cannot be issued.' });
      return res.status(409).json({ success: false, message: 'No copies are currently available to issue.' });
    }
    decrementedBookId = book._id;

    const issue = await BookIssue.create({
      bookId: book._id,
      borrowerId: borrower._id,
      borrowerModel: borrowerType === 'teacher' ? 'Teacher' : 'Student',
      borrowerType,
      issueDate: iDate,
      dueDate: dDate,
      status: 'issued',
      dailyFineAmount: dailyFineAmount !== undefined ? Math.max(0, Number(dailyFineAmount)) : 5,
      maxFineAmount: maxFineAmount !== undefined ? Math.max(0, Number(maxFineAmount)) : 500,
      maxRenewals: maxRenewals !== undefined ? Math.max(0, Number(maxRenewals)) : 2,
      remarks: String(remarks || '').trim(),
      schoolId: scope.schoolId,
      issuedBy: req.user._id,
    });
    decrementedBookId = null;

    const populated = await BookIssue.findById(issue._id).populate(ISSUE_POPULATE);
    return res.status(201).json({
      success: true,
      message: 'Book issued successfully.',
      data: populated,
    });
  } catch (err) {
    // Compensate inventory if issue record creation failed after decrement
    if (decrementedBookId && schoolIdRef) {
      await LibraryBook.updateOne(
        { _id: decrementedBookId, schoolId: schoolIdRef },
        { $inc: { availableCopies: 1 } }
      ).catch(() => {});
    }
    const handled = handleMongooseError(res, err);
    if (handled) return handled;
    return res.status(500).json({ success: false, message: 'Failed to issue book.' });
  }
}

async function listIssues(req, res) {
  try {
    const scope = resolvePart10SchoolId(req);
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    const filter = { schoolId: scope.schoolId };
    if (req.query.status && BookIssue.STATUSES.includes(req.query.status)) {
      if (req.query.status === 'overdue') {
        filter.status = { $in: ['issued', 'overdue'] };
        filter.dueDate = { $lt: new Date() };
      } else {
        filter.status = req.query.status;
      }
    }
    if (req.query.borrowerType && BookIssue.BORROWER_TYPES.includes(req.query.borrowerType)) {
      filter.borrowerType = req.query.borrowerType;
    }

    if (req.user.role === ROLES.STUDENT || req.user.role === ROLES.PARENT) {
      const students = await getAuthorizedStudentsForUser(req.user, scope.schoolId);
      filter.borrowerType = 'student';
      filter.borrowerId = { $in: students.map((s) => s._id) };
    } else if (req.user.role === ROLES.TEACHER) {
      const teacher = await getTeacherForUser(req.user, scope.schoolId);
      if (!teacher) return res.status(200).json({ success: true, data: [], pagination: paginationMeta(0, 1, 20, 0) });
      filter.borrowerType = 'teacher';
      filter.borrowerId = teacher._id;
    }

    const { page, limit, skip } = getPagination(req.query);
    const [items, total] = await Promise.all([
      BookIssue.find(filter).populate(ISSUE_POPULATE).sort({ issueDate: -1 }).skip(skip).limit(limit),
      BookIssue.countDocuments(filter),
    ]);

    const now = new Date();
    const enriched = items.map((doc) => {
      const json = doc.toJSON();
      if (doc.status !== 'returned') {
        const calc = computeLibraryFine({
          dueDate: doc.dueDate,
          asOfDate: now,
          dailyFineAmount: doc.dailyFineAmount,
          maxFineAmount: doc.maxFineAmount,
        });
        json.isOverdue = calc.overdueDays > 0;
        json.overdueDays = calc.overdueDays;
        if (!doc.fineWaived && calc.fineAmount > doc.fineAmount) {
          json.calculatedFine = calc.fineAmount;
          json.unpaidFine = Math.max(0, roundMoney(calc.fineAmount - (doc.finePaid || 0)));
        }
      }
      return json;
    });

    return res.status(200).json({
      success: true,
      data: enriched,
      pagination: paginationMeta(total, page, limit, enriched.length),
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load book issues.' });
  }
}

async function getIssueById(req, res) {
  try {
    const scope = resolvePart10SchoolId(req);
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid issue ID.' });
    }

    const issue = await BookIssue.findOne({ _id: req.params.id, schoolId: scope.schoolId }).populate(ISSUE_POPULATE);
    if (!issue) return res.status(404).json({ success: false, message: 'Book issue record not found.' });

    if (req.user.role === ROLES.STUDENT || req.user.role === ROLES.PARENT) {
      const students = await getAuthorizedStudentsForUser(req.user, scope.schoolId);
      if (issue.borrowerType !== 'student' || !students.some((s) => String(s._id) === String(issue.borrowerId._id))) {
        return res.status(403).json({ success: false, message: 'Access denied to this issue record.' });
      }
    } else if (req.user.role === ROLES.TEACHER) {
      const teacher = await getTeacherForUser(req.user, scope.schoolId);
      if (!teacher || issue.borrowerType !== 'teacher' || String(issue.borrowerId._id) !== String(teacher._id)) {
        return res.status(403).json({ success: false, message: 'Access denied to this issue record.' });
      }
    }

    return res.status(200).json({ success: true, data: issue });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load issue details.' });
  }
}

async function returnBook(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, { allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN] });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid issue ID.' });
    }

    const returnDate = req.body && req.body.returnDate ? new Date(req.body.returnDate) : new Date();
    if (Number.isNaN(returnDate.getTime())) {
      return res.status(400).json({ success: false, message: 'Invalid returnDate.' });
    }

    // Atomic state transition prevents double-returning the same issue & inflating inventory
    const issue = await BookIssue.findOneAndUpdate(
      { _id: req.params.id, schoolId: scope.schoolId, status: { $in: ['issued', 'overdue'] } },
      { $set: { status: 'returned', returnDate, returnedTo: req.user._id } },
      { new: true }
    );
    if (!issue) {
      const exists = await BookIssue.findOne({ _id: req.params.id, schoolId: scope.schoolId });
      if (!exists) return res.status(404).json({ success: false, message: 'Book issue record not found.' });
      return res.status(409).json({ success: false, message: 'This book has already been returned.' });
    }

    const { overdueDays, fineAmount } = computeLibraryFine({
      dueDate: issue.dueDate,
      asOfDate: returnDate,
      dailyFineAmount: issue.dailyFineAmount,
      maxFineAmount: issue.maxFineAmount,
    });

    if (fineAmount > 0 && !issue.fineWaived) {
      issue.fineAmount = fineAmount;
      issue.fineAuditHistory.push({
        action: 'calculated',
        amount: fineAmount,
        reason: `Returned ${overdueDays} day(s) overdue.`,
        actorId: req.user._id,
      });
    }
    if (req.body && req.body.remarks) {
      issue.remarks = String(req.body.remarks).trim();
    }
    await issue.save();

    await LibraryBook.updateOne(
      { _id: issue.bookId, schoolId: scope.schoolId },
      { $inc: { availableCopies: 1 } }
    );

    const populated = await BookIssue.findById(issue._id).populate(ISSUE_POPULATE);
    return res.status(200).json({
      success: true,
      message: fineAmount > 0
        ? `Book returned. Overdue fine calculated: ₹${fineAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`
        : 'Book returned successfully.',
      data: populated,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to return book.' });
  }
}

async function renewBook(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, { allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN] });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid issue ID.' });
    }

    const issue = await BookIssue.findOne({ _id: req.params.id, schoolId: scope.schoolId });
    if (!issue) return res.status(404).json({ success: false, message: 'Book issue record not found.' });
    if (issue.status === 'returned') {
      return res.status(409).json({ success: false, message: 'Returned books cannot be renewed.' });
    }
    if (issue.renewalCount >= issue.maxRenewals) {
      return res.status(409).json({
        success: false,
        message: `Maximum renewal limit (${issue.maxRenewals}) reached.`,
      });
    }

    const extendDays = Math.min(30, Math.max(1, Number((req.body && req.body.days) || 14)));
    const baseDue = new Date(Math.max(new Date(issue.dueDate).getTime(), Date.now()));
    const newDue = req.body && req.body.newDueDate
      ? new Date(req.body.newDueDate)
      : new Date(baseDue.getTime() + extendDays * 24 * 60 * 60 * 1000);

    if (Number.isNaN(newDue.getTime()) || newDue <= new Date(issue.dueDate)) {
      return res.status(400).json({ success: false, message: 'newDueDate must be later than the current dueDate.' });
    }

    issue.dueDate = newDue;
    issue.renewalCount += 1;
    issue.status = 'issued';
    await issue.save();

    const populated = await BookIssue.findById(issue._id).populate(ISSUE_POPULATE);
    return res.status(200).json({
      success: true,
      message: `Book renewed until ${newDue.toISOString().slice(0, 10)}.`,
      data: populated,
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to renew book.' });
  }
}

async function payFine(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, { allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN] });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid issue ID.' });
    }

    const issue = await BookIssue.findOne({ _id: req.params.id, schoolId: scope.schoolId });
    if (!issue) return res.status(404).json({ success: false, message: 'Book issue record not found.' });

    const amount = roundMoney(Number(req.body && req.body.amount));
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ success: false, message: 'Payment amount must be greater than zero.' });
    }

    if (issue.status !== 'returned') {
      const calc = computeLibraryFine({
        dueDate: issue.dueDate,
        dailyFineAmount: issue.dailyFineAmount,
        maxFineAmount: issue.maxFineAmount,
      });
      if (calc.fineAmount > issue.fineAmount) issue.fineAmount = calc.fineAmount;
    }

    const remaining = roundMoney(Math.max(0, issue.fineAmount - issue.finePaid));
    if (issue.fineWaived || remaining <= 0) {
      return res.status(409).json({ success: false, message: 'There is no unpaid fine on this issue record.' });
    }
    if (amount > remaining) {
      return res.status(400).json({
        success: false,
        message: `Payment amount (${amount}) exceeds unpaid fine (${remaining}).`,
      });
    }

    issue.finePaid = roundMoney(issue.finePaid + amount);
    issue.fineAuditHistory.push({
      action: 'paid',
      amount,
      reason: String((req.body && req.body.remarks) || 'Fine payment recorded manually.').trim(),
      actorId: req.user._id,
    });
    await issue.save();

    return res.status(200).json({ success: true, message: 'Fine payment recorded.', data: issue });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to record fine payment.' });
  }
}

async function waiveFine(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, { allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN] });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid issue ID.' });
    }

    const reason = String((req.body && req.body.reason) || '').trim();
    if (!reason) {
      return res.status(400).json({ success: false, message: 'A waiver reason is required for the audit trail.' });
    }

    const issue = await BookIssue.findOne({ _id: req.params.id, schoolId: scope.schoolId });
    if (!issue) return res.status(404).json({ success: false, message: 'Book issue record not found.' });

    const waivedAmt = roundMoney(Math.max(0, issue.fineAmount - issue.finePaid));
    issue.fineWaived = true;
    issue.fineWaivedReason = reason.slice(0, 400);
    issue.fineAuditHistory.push({
      action: 'waived',
      amount: waivedAmt,
      reason: reason.slice(0, 400),
      actorId: req.user._id,
    });
    await issue.save();

    return res.status(200).json({ success: true, message: 'Library fine waived.', data: issue });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to waive fine.' });
  }
}

async function getOverdueBooks(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, { allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN] });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    const now = new Date();
    const issues = await BookIssue.find({
      schoolId: scope.schoolId,
      status: { $in: ['issued', 'overdue'] },
      dueDate: { $lt: now },
    })
      .populate(ISSUE_POPULATE)
      .sort({ dueDate: 1 });

    const data = issues.map((doc) => {
      const calc = computeLibraryFine({
        dueDate: doc.dueDate,
        asOfDate: now,
        dailyFineAmount: doc.dailyFineAmount,
        maxFineAmount: doc.maxFineAmount,
      });
      const json = doc.toJSON();
      json.overdueDays = calc.overdueDays;
      json.calculatedFine = doc.fineWaived ? 0 : calc.fineAmount;
      json.unpaidFine = doc.fineWaived ? 0 : Math.max(0, roundMoney(calc.fineAmount - (doc.finePaid || 0)));
      return json;
    });

    return res.status(200).json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load overdue books.' });
  }
}

async function getBorrowerHistory(req, res) {
  try {
    const scope = resolvePart10SchoolId(req);
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    const { borrowerId } = req.params;
    if (!isValidObjectId(borrowerId)) {
      return res.status(400).json({ success: false, message: 'Invalid borrowerId.' });
    }

    if (req.user.role === ROLES.STUDENT || req.user.role === ROLES.PARENT) {
      const students = await getAuthorizedStudentsForUser(req.user, scope.schoolId);
      if (!students.some((s) => String(s._id) === String(borrowerId))) {
        return res.status(403).json({ success: false, message: 'Access denied to this borrower history.' });
      }
    } else if (req.user.role === ROLES.TEACHER) {
      const teacher = await getTeacherForUser(req.user, scope.schoolId);
      if (!teacher || String(teacher._id) !== String(borrowerId)) {
        return res.status(403).json({ success: false, message: 'Access denied to this borrower history.' });
      }
    }

    const history = await BookIssue.find({ schoolId: scope.schoolId, borrowerId })
      .populate(ISSUE_POPULATE)
      .sort({ issueDate: -1 });

    return res.status(200).json({ success: true, data: history });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load borrower history.' });
  }
}

async function getLibraryStats(req, res) {
  try {
    const scope = resolvePart10SchoolId(req, { allowedRoles: [ROLES.SUPER_ADMIN, ROLES.SCHOOL_ADMIN] });
    if (scope.error) return res.status(scope.status).json({ success: false, message: scope.error });

    const now = new Date();
    const [inventoryAgg, activeIssues, overdueCount, finesAgg, categoryCount, byCategory] = await Promise.all([
      LibraryBook.aggregate([
        { $match: { schoolId: scope.schoolId, status: 'active' } },
        {
          $group: {
            _id: null,
            titles: { $sum: 1 },
            totalCopies: { $sum: '$totalCopies' },
            availableCopies: { $sum: '$availableCopies' },
          },
        },
      ]),
      BookIssue.countDocuments({ schoolId: scope.schoolId, status: { $in: ['issued', 'overdue'] } }),
      BookIssue.countDocuments({ schoolId: scope.schoolId, status: { $in: ['issued', 'overdue'] }, dueDate: { $lt: now } }),
      BookIssue.aggregate([
        { $match: { schoolId: scope.schoolId } },
        {
          $group: {
            _id: null,
            totalFineAmount: { $sum: { $cond: ['$fineWaived', 0, '$fineAmount'] } },
            totalFinePaid: { $sum: '$finePaid' },
          },
        },
      ]),
      LibraryCategory.countDocuments({ schoolId: scope.schoolId, isActive: true }),
      LibraryBook.aggregate([
        { $match: { schoolId: scope.schoolId, status: 'active' } },
        { $group: { _id: '$category', titles: { $sum: 1 }, copies: { $sum: '$totalCopies' } } },
        { $sort: { copies: -1 } },
        { $limit: 10 },
      ]),
    ]);

    const inv = inventoryAgg[0] || { titles: 0, totalCopies: 0, availableCopies: 0 };
    const fineInfo = finesAgg[0] || { totalFineAmount: 0, totalFinePaid: 0 };

    return res.status(200).json({
      success: true,
      data: {
        totalTitles: inv.titles,
        totalCopies: inv.totalCopies,
        availableCopies: inv.availableCopies,
        issuedCopies: Math.max(0, inv.totalCopies - inv.availableCopies),
        activeIssues,
        overdueCount,
        categoryCount,
        totalFinesCollected: roundMoney(fineInfo.totalFinePaid),
        totalFinesUnpaid: roundMoney(Math.max(0, fineInfo.totalFineAmount - fineInfo.totalFinePaid)),
        byCategory,
      },
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to load library statistics.' });
  }
}

module.exports = {
  listCategories,
  createCategory,
  createBook,
  listBooks,
  getBookById,
  updateBook,
  deleteBook,
  issueBook,
  listIssues,
  getIssueById,
  returnBook,
  renewBook,
  payFine,
  waiveFine,
  getOverdueBooks,
  getBorrowerHistory,
  getLibraryStats,
};
