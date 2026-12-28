#import <Foundation/Foundation.h>
#import <objc/runtime.h>
#import <os/log.h>

/// React Native keeps closed scroll views and hands them to the next screen. One of them came back with its row
/// out of sight (Add exercise, second time). A new one costs next to nothing, so none is kept:
/// `RCTComponentViewFactory` asks the class `shouldBeRecycled` when it registers it, which is after `+load`.
@interface FreshScroll : NSObject
@end

@implementation FreshScroll

+ (void)load
{
  Class kind = object_getClass(NSClassFromString(@"RCTScrollViewComponentView"));
  BOOL done = kind != Nil && class_addMethod(kind, NSSelectorFromString(@"shouldBeRecycled"), imp_implementationWithBlock(^BOOL(id _) { return NO; }), "B@:");
  os_log(OS_LOG_DEFAULT, "beyond: scroll views are never reused: %{public}s", done ? "yes" : "no");
}

@end
