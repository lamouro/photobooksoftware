(module
  (memory (export "memory") 1)

  (func (export "mix")
    (param $from i32) (param $weights i32) (param $bias i32) (param $to i32)
    (param $cells i32) (param $depth i32) (param $size i32) (param $slope f32)
    (local $part i32) (local $left i32) (local $in i32) (local $by i32)
    (local $sum0 v128) (local $sum1 v128) (local $sum2 v128) (local $sum3 v128)
    (local $value v128)
    (loop $eachCell
      (local.set $part (i32.const 0))
      (loop $eachPart
        (local.set $sum0 (v128.load (i32.add (local.get $bias) (local.get $part))))
        (local.set $sum1 (v128.load offset=16 (i32.add (local.get $bias) (local.get $part))))
        (local.set $sum2 (v128.load offset=32 (i32.add (local.get $bias) (local.get $part))))
        (local.set $sum3 (v128.load offset=48 (i32.add (local.get $bias) (local.get $part))))
        (local.set $in (local.get $from))
        (local.set $by (i32.add (local.get $weights) (local.get $part)))
        (local.set $left (local.get $depth))
        (loop $eachInput
          (local.set $value (v128.load32_splat (local.get $in)))
          (local.set $sum0 (f32x4.add (local.get $sum0)
            (f32x4.mul (local.get $value) (v128.load (local.get $by)))))
          (local.set $sum1 (f32x4.add (local.get $sum1)
            (f32x4.mul (local.get $value) (v128.load offset=16 (local.get $by)))))
          (local.set $sum2 (f32x4.add (local.get $sum2)
            (f32x4.mul (local.get $value) (v128.load offset=32 (local.get $by)))))
          (local.set $sum3 (f32x4.add (local.get $sum3)
            (f32x4.mul (local.get $value) (v128.load offset=48 (local.get $by)))))
          (local.set $in (i32.add (local.get $in) (i32.const 4)))
          (local.set $by (i32.add (local.get $by) (i32.shl (local.get $size) (i32.const 2))))
          (br_if $eachInput (local.tee $left (i32.sub (local.get $left) (i32.const 1)))))
        (call $keep (local.get $to) (local.get $sum0) (local.get $slope))
        (call $keep (i32.add (local.get $to) (i32.const 16)) (local.get $sum1) (local.get $slope))
        (call $keep (i32.add (local.get $to) (i32.const 32)) (local.get $sum2) (local.get $slope))
        (call $keep (i32.add (local.get $to) (i32.const 48)) (local.get $sum3) (local.get $slope))
        (local.set $to (i32.add (local.get $to) (i32.const 64)))
        (local.set $part (i32.add (local.get $part) (i32.const 64)))
        (br_if $eachPart
          (i32.lt_u (local.get $part) (i32.shl (local.get $size) (i32.const 2)))))
      (local.set $from (local.get $in))
      (br_if $eachCell (local.tee $cells (i32.sub (local.get $cells) (i32.const 1))))))

  (func $keep (param $to i32) (param $value v128) (param $slope f32)
    (v128.store (local.get $to)
      (f32x4.max (local.get $value)
        (f32x4.mul (local.get $value) (f32x4.splat (local.get $slope))))))

  (func (export "add")
    (param $from i32) (param $weights i32) (param $to i32) (param $cells i32) (param $depth i32)
    (local $at i32) (local $bytes i32)
    (local.set $bytes (i32.shl (local.get $depth) (i32.const 2)))
    (loop $eachCell
      (local.set $at (i32.const 0))
      (loop $eachPart
        (v128.store (i32.add (local.get $to) (local.get $at))
          (f32x4.add (v128.load (i32.add (local.get $to) (local.get $at)))
            (f32x4.mul
              (v128.load (i32.add (local.get $from) (local.get $at)))
              (v128.load (i32.add (local.get $weights) (local.get $at))))))
        (br_if $eachPart
          (i32.lt_u (local.tee $at (i32.add (local.get $at) (i32.const 16))) (local.get $bytes))))
      (local.set $from (i32.add (local.get $from) (local.get $bytes)))
      (local.set $to (i32.add (local.get $to) (local.get $bytes)))
      (br_if $eachCell (local.tee $cells (i32.sub (local.get $cells) (i32.const 1))))))

  (func (export "strongest")
    (param $from i32) (param $to i32) (param $cells i32) (param $depth i32)
    (param $across i32) (param $down i32) (param $step i32)
    (local $at i32) (local $in i32)
    (loop $eachCell
      (local.set $at (i32.const 0))
      (loop $eachPart
        (local.set $in (i32.add (local.get $from) (local.get $at)))
        (v128.store (i32.add (local.get $to) (local.get $at))
          (f32x4.max
            (f32x4.max
              (v128.load (local.get $in))
              (v128.load (i32.add (local.get $in) (local.get $across))))
            (f32x4.max
              (v128.load (i32.add (local.get $in) (local.get $down)))
              (v128.load
                (i32.add (i32.add (local.get $in) (local.get $down)) (local.get $across))))))
        (br_if $eachPart
          (i32.lt_u (local.tee $at (i32.add (local.get $at) (i32.const 16))) (local.get $depth))))
      (local.set $from (i32.add (local.get $from) (local.get $step)))
      (local.set $to (i32.add (local.get $to) (local.get $depth)))
      (br_if $eachCell (local.tee $cells (i32.sub (local.get $cells) (i32.const 1))))))

  (func (export "gather")
    (param $from i32) (param $line i32) (param $to i32) (param $cells i32)
    (local $row i32) (local $in i32)
    (loop $eachCell
      (local.set $in (local.get $from))
      (local.set $row (i32.const 3))
      (loop $eachRow
        (v128.store (local.get $to) (v128.load (local.get $in)))
        (v128.store offset=16 (local.get $to) (v128.load offset=16 (local.get $in)))
        (f32.store offset=32 (local.get $to) (f32.load offset=32 (local.get $in)))
        (local.set $to (i32.add (local.get $to) (i32.const 36)))
        (local.set $in (i32.add (local.get $in) (local.get $line)))
        (br_if $eachRow (local.tee $row (i32.sub (local.get $row) (i32.const 1)))))
      (local.set $from (i32.add (local.get $from) (i32.const 12)))
      (br_if $eachCell (local.tee $cells (i32.sub (local.get $cells) (i32.const 1)))))))
