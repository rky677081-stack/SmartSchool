const mongoose = require('mongoose');

const BOOK_STATUSES = Object.freeze(['active', 'inactive']);

const libraryBookSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Book title is required'],
      trim: true,
      maxlength: [200, 'Title cannot exceed 200 characters'],
      index: true,
    },
    author: {
      type: String,
      required: [true, 'Author is required'],
      trim: true,
      maxlength: [150, 'Author cannot exceed 150 characters'],
      index: true,
    },
    isbn: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: [32, 'ISBN cannot exceed 32 characters'],
      default: '',
      index: true,
    },
    publisher: {
      type: String,
      trim: true,
      maxlength: [150, 'Publisher cannot exceed 150 characters'],
      default: '',
    },
    edition: {
      type: String,
      trim: true,
      maxlength: [60, 'Edition cannot exceed 60 characters'],
      default: '',
    },
    category: {
      type: String,
      required: [true, 'Category is required'],
      trim: true,
      maxlength: [80, 'Category cannot exceed 80 characters'],
      index: true,
    },
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LibraryCategory',
      default: null,
    },
    language: {
      type: String,
      trim: true,
      maxlength: [50, 'Language cannot exceed 50 characters'],
      default: 'English',
    },
    publicationYear: {
      type: Number,
      default: null,
      min: [1400, 'Publication year must be valid'],
      max: [2100, 'Publication year cannot exceed 2100'],
    },
    accessionNumber: {
      type: String,
      required: [true, 'Accession number is required'],
      trim: true,
      uppercase: true,
      maxlength: [60, 'Accession number cannot exceed 60 characters'],
    },
    totalCopies: {
      type: Number,
      required: [true, 'Total copies is required'],
      min: [1, 'Total copies must be at least 1'],
      max: [10000, 'Total copies cannot exceed 10000'],
    },
    availableCopies: {
      type: Number,
      required: [true, 'Available copies is required'],
      min: [0, 'Available copies cannot be negative'],
      validate: {
        validator(v) {
          return typeof this.totalCopies !== 'number' || v <= this.totalCopies;
        },
        message: 'Available copies cannot exceed total copies.',
      },
    },
    shelfLocation: {
      type: String,
      trim: true,
      maxlength: [80, 'Shelf location cannot exceed 80 characters'],
      default: '',
    },
    description: {
      type: String,
      trim: true,
      maxlength: [1000, 'Description cannot exceed 1000 characters'],
      default: '',
    },
    schoolId: {
      type: String,
      required: [true, 'schoolId is required'],
      trim: true,
      uppercase: true,
      match: [/^[A-Z0-9]{7}$/, 'schoolId must be a 7-character code'],
      index: true,
    },
    status: {
      type: String,
      enum: { values: BOOK_STATUSES, message: 'Status must be active or inactive' },
      default: 'active',
      index: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform(doc, ret) {
        ret.id = ret._id.toString();
        ret.issuedCopies = Math.max(0, (ret.totalCopies || 0) - (ret.availableCopies || 0));
        delete ret.__v;
        return ret;
      },
    },
  }
);

libraryBookSchema.index({ schoolId: 1, accessionNumber: 1 }, { unique: true });

const LibraryBook = mongoose.model('LibraryBook', libraryBookSchema);
LibraryBook.STATUSES = BOOK_STATUSES;

module.exports = LibraryBook;
